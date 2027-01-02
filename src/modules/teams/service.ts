import {
  ConsentChannel,
  ConsentPurpose,
  EventType,
  OtpPurpose,
  Prisma,
  QrPurpose,
  TeamStatus,
  UserRole,
} from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword, normalizeEmail } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { consumeVerifiedOtpGrant } from "@/modules/auth/otp";
import {
  createRotatedSession,
  type AuthSession,
} from "@/modules/auth/session";
import type { RequestContext } from "@/modules/auth/service";
import { issueOpaqueQrToken } from "@/modules/checkin/qr-token";
import { ensureConfirmedTeamArtifacts, sanitizeCommunityUrl } from "@/modules/payments/settlement";
import { allocateTeamCode } from "@/modules/teams/code-gen";
import type { RegisterTeamInput } from "@/modules/teams/schemas";

export interface RegisterTeamResult {
  team: {
    id: string;
    code: string;
    name: string;
    status: TeamStatus;
    eventSlug: string;
    eventName: string;
    feePaise: number;
    currency: string;
    memberCount: number;
    paymentReady: boolean;
    isFree: boolean;
    confirmed: boolean;
    whatsappCommunityUrl: string | null;
  };
  session?: { rawToken: string; expiresAt: Date };
  user: { id: string; email: string; role: UserRole };
}

function mapPrismaUniqueError(err: unknown): AppError | null {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") {
    return null;
  }
  const target = String(err.meta?.target ?? "");
  if (target.includes("team_members") || (target.includes("event_id") && target.includes("email"))) {
    return new AppError(
      409,
      "MEMBER_ALREADY_REGISTERED",
      "One of the member emails is already registered in another team for this event.",
    );
  }
  if (target.includes("leader_user_id")) {
    return new AppError(
      409,
      "ALREADY_LEADS_TEAM",
      "Your account already leads a team for this event.",
    );
  }
  if (target.includes("name")) {
    return new AppError(
      409,
      "TEAM_NAME_TAKEN",
      "That team name is already taken for this event. Please choose another.",
    );
  }
  return new AppError(409, "CONFLICT", "A conflicting team record already exists.");
}

export async function registerTeam(
  input: RegisterTeamInput,
  currentSession: AuthSession | null,
  ctx: RequestContext,
): Promise<RegisterTeamResult> {
  await enforceRateLimit({
    scope: "register_ip",
    key: ctx.ipHash,
    maxRequests: 200,
    windowSeconds: 600,
  });

  // 1. Validate event & deadline on the server (never trust client deadlines or fees).
  const event = await db.event.findUnique({
    where: { slug: input.eventSlug },
  });
  if (!event) {
    throw new AppError(400, "INVALID_EVENT", "Selected event is not open for registration.");
  }
  if (!event.registrationOpen || event.registrationDeadline.getTime() < Date.now()) {
    throw new AppError(400, "REGISTRATION_CLOSED", "Registration for this event has closed.");
  }

  // 2. Validate team size bounds from DB.
  if (input.members.length < event.minTeamSize || input.members.length > event.maxTeamSize) {
    throw new AppError(
      400,
      "INVALID_TEAM_SIZE",
      `Team size for ${event.name} must be between ${event.minTeamSize} and ${event.maxTeamSize} members.`,
    );
  }

  // 2b. Podcast & Ideathon are strictly for SNIST students only.
  if (event.type === EventType.PODCAST || event.type === EventType.IDEATHON) {
    for (const m of input.members) {
      if (!/snist|sreenidhi/i.test(m.college)) {
        throw new AppError(
          400,
          "SNIST_ONLY_EVENT",
          `${event.name} is open only for SNIST students.`,
        );
      }
      if (!/^[0-9]{2}31[0-9A-Za-z]{5,10}$/i.test(m.rollNumber.trim())) {
        throw new AppError(
          400,
          "INVALID_SNIST_ROLL",
          "Enter a valid SNIST roll number (e.g. 24311A0501).",
        );
      }
    }
  }

  // 3. Validate exactly one lead and unique member emails inside the team.
  const leads = input.members.filter((m) => m.isLead);
  if (leads.length !== 1 || !leads[0]) {
    throw new AppError(400, "INVALID_LEAD", "Exactly one team member must be designated as Team Lead.");
  }
  const lead = leads[0];
  const leadEmail = normalizeEmail(lead.email);

  const uniqueEmails = new Set(input.members.map((m) => normalizeEmail(m.email)));
  if (uniqueEmails.size !== input.members.length) {
    throw new AppError(400, "DUPLICATE_MEMBER_EMAIL", "Each member in a team must have a unique email address.");
  }

  // 4. Read privacy policy version (server-controlled).
  const policySetting = await db.setting.findUnique({
    where: { key: "privacy.policy_version" },
    select: { valueJson: true },
  });
  const policyVersion =
    typeof policySetting?.valueJson === "string" ? policySetting.valueJson : "2026-12-v1";

  // Pre-hash password only if a new user might be created (never overwrites existing password).
  const maybePasswordHash = input.password ? await hashPassword(input.password) : null;
  const now = new Date();

  let txResult: {
    user: { id: string; email: string; role: UserRole };
    isNewUser: boolean;
    team: { id: string; code: string; name: string; status: TeamStatus };
    isFreeEvent: boolean;
  };

  try {
    txResult = await db.$transaction(async (tx) => {
      // Atomically consume the lead email OTP verification grant.
      await consumeVerifiedOtpGrant(tx, {
        verificationToken: input.verificationToken,
        expectedPurpose: OtpPurpose.LEAD_EMAIL_VERIFY,
        expectedEmail: leadEmail,
      });

      const existingUser = await tx.user.findUnique({
        where: { email: leadEmail },
        select: { id: true, email: true, role: true, isActive: true },
      });

      let user: { id: string; email: string; role: UserRole };
      let isNewUser = false;

      if (existingUser) {
        // SPEC: A second-event registration requires signing in. Never overwrite an existing password.
        if (!existingUser.isActive) {
          throw new AppError(403, "ACCOUNT_DISABLED", "This account is currently disabled.");
        }
        if (!currentSession || currentSession.userId !== existingUser.id) {
          throw new AppError(
            401,
            "SIGN_IN_REQUIRED",
            "This email is already registered. Please sign in before registering for a second event.",
          );
        }
        user = { id: existingUser.id, email: existingUser.email, role: existingUser.role };
      } else {
        if (!maybePasswordHash) {
          throw new AppError(
            400,
            "PASSWORD_REQUIRED",
            "Please set a password (10–128 characters with uppercase, lowercase, number, and special character) for the team-lead account.",
          );
        }
        const created = await tx.user.create({
          data: {
            email: leadEmail,
            passwordHash: maybePasswordHash,
            role: UserRole.STUDENT, // Hardcoded; never trust client role.
            isActive: true,
            emailVerifiedAt: now,
          },
          select: { id: true, email: true, role: true },
        });
        user = created;
        isNewUser = true;
      }

      let trimmedTeamName: string;
      if (event.type === EventType.PODCAST) {
        const base = `Solo - ${lead.name.trim()}`.slice(0, 60);
        const emailTag = leadEmail.split("@")[0]?.slice(0, 14) ?? "user";
        const candidate = `${base} (${emailTag})`.slice(0, 80);
        const clash = await tx.team.findFirst({
          where: { eventId: event.id, name: { equals: candidate, mode: "insensitive" } },
          select: { id: true },
        });
        trimmedTeamName = clash
          ? `${base.slice(0, 50)}-${Date.now().toString(36)}`.slice(0, 80)
          : candidate;
      } else {
        trimmedTeamName = input.teamName.trim();
        const duplicateName = await tx.team.findFirst({
          where: {
            eventId: event.id,
            name: { equals: trimmedTeamName, mode: "insensitive" },
          },
          select: { id: true },
        });
        if (duplicateName) {
          throw new AppError(
            409,
            "TEAM_NAME_TAKEN",
            "That team name is already taken for this event. Please choose another.",
          );
        }
      }

      const code = await allocateTeamCode(tx, event.id, event.codePrefix);
      const isFreeEvent = event.feePaise <= 0;

      const team = await tx.team.create({
        data: {
          eventId: event.id,
          leaderUserId: user.id,
          code,
          name: trimmedTeamName,
          // Server-authoritative: free events confirm immediately; paid events wait for verified webhook/reconciliation.
          status: isFreeEvent ? TeamStatus.PAID : TeamStatus.INCOMPLETE,
        },
        select: { id: true, code: true, name: true, status: true },
      });

      const createdMembers = await Promise.all(
        input.members.map((m) =>
          tx.teamMember.create({
            data: {
              teamId: team.id,
              eventId: event.id,
              name: m.name.trim(),
              email: normalizeEmail(m.email),
              phoneE164: m.phone,
              college: m.college.trim(),
              academicYear: m.academicYear.trim(),
              rollNumber: m.rollNumber.trim(),
              isLead: m.isLead,
            },
            select: { id: true, name: true, email: true, isLead: true },
          }),
        ),
      );

      const leadMember = createdMembers.find((m) => m.isLead);

      // Provision passwordless STUDENT accounts for non-lead team members so they
      // can also sign in with LOGIN_OTP to view their team's dashboard & QRs.
      // skipDuplicates ensures existing accounts/passwords are never overwritten.
      const nonLeadEmails = input.members
        .filter((m) => !m.isLead)
        .map((m) => normalizeEmail(m.email));
      if (nonLeadEmails.length > 0) {
        await tx.user.createMany({
          data: nonLeadEmails.map((memberEmail) => ({
            email: memberEmail,
            passwordHash: null,
            role: UserRole.STUDENT,
            isActive: true,
          })),
          skipDuplicates: true,
        });
      }

      const consentRows: Prisma.ConsentCreateManyInput[] = [
        {
          userId: user.id,
          teamMemberId: leadMember?.id ?? null,
          purpose: ConsentPurpose.REGISTRATION_PRIVACY,
          channel: ConsentChannel.WEB,
          policyVersion,
          source: "REGISTRATION_FORM",
          ipHash: ctx.ipHash,
          grantedAt: now,
        },
      ];

      if (input.emailUpdatesOptIn) {
        consentRows.push({
          userId: user.id,
          teamMemberId: leadMember?.id ?? null,
          purpose: ConsentPurpose.PAYMENT_REMINDERS,
          channel: ConsentChannel.EMAIL,
          policyVersion,
          source: "REGISTRATION_FORM",
          ipHash: ctx.ipHash,
          grantedAt: now,
        });
      }

      if (input.whatsappOptIn) {
        for (const member of createdMembers) {
          consentRows.push({
            userId: member.isLead ? user.id : null,
            teamMemberId: member.id,
            purpose: ConsentPurpose.PAYMENT_REMINDERS,
            channel: ConsentChannel.WHATSAPP,
            policyVersion,
            source: "REGISTRATION_FORM",
            ipHash: ctx.ipHash,
            grantedAt: now,
          });
        }
      }

      await tx.consent.createMany({ data: consentRows });

      // Issue initial opaque registration QR token (only hash stored in DB; ID enables deterministic signed display).
      const { qrTokenId, tokenHash } = issueOpaqueQrToken();
      await tx.qrToken.create({
        data: {
          id: qrTokenId,
          teamId: team.id,
          eventId: event.id,
          purpose: QrPurpose.REGISTRATION,
          tokenHash,
          issuedById: user.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          actorRole: user.role,
          action: "TEAM_REGISTERED",
          targetType: "Team",
          targetId: team.id,
          afterJson: {
            code: team.code,
            eventSlug: event.slug,
            status: team.status,
            isFree: isFreeEvent,
            memberCount: createdMembers.length,
            whatsappOptIn: input.whatsappOptIn,
          },
          ip: ctx.ip,
          userAgent: ctx.userAgent?.slice(0, 512),
          requestId: ctx.requestId,
        },
      });

      if (isFreeEvent) {
        await ensureConfirmedTeamArtifacts(tx, {
          teamId: team.id,
          eventId: event.id,
          leaderUserId: user.id,
          teamName: team.name,
          teamCode: team.code,
          eventName: event.name,
          whatsappCommunityUrl: event.whatsappCommunityUrl,
          lead: leadMember,
          isFree: true,
        });

        await tx.auditLog.create({
          data: {
            actorUserId: user.id,
            actorRole: user.role,
            action: "FREE_TEAM_CONFIRMED",
            targetType: "Team",
            targetId: team.id,
            afterJson: {
              code: team.code,
              eventSlug: event.slug,
              status: TeamStatus.PAID,
              isFree: true,
              source: "REGISTRATION",
            },
            ip: ctx.ip,
            userAgent: ctx.userAgent?.slice(0, 512),
            requestId: ctx.requestId,
          },
        });
      }

      return { user, isNewUser, team, isFreeEvent };
    });
  } catch (err) {
    const mapped = mapPrismaUniqueError(err);
    if (mapped) throw mapped;
    // Handle case-insensitive functional index unique violation raised inside raw message
    if (err instanceof Error && /uq_teams_event_name_ci/i.test(err.message)) {
      throw new AppError(
        409,
        "TEAM_NAME_TAKEN",
        "That team name is already taken for this event. Please choose another.",
      );
    }
    throw err;
  }

  let rotatedSession: { rawToken: string; expiresAt: Date } | undefined;
  if (txResult.isNewUser || !currentSession) {
    const createdSession = await createRotatedSession({
      userId: txResult.user.id,
      previousRawToken: ctx.previousRawSessionToken,
      ipHash: ctx.ipHash,
      userAgent: ctx.userAgent,
    });
    rotatedSession = { rawToken: createdSession.rawToken, expiresAt: createdSession.expiresAt };
  }

  return {
    team: {
      id: txResult.team.id,
      code: txResult.team.code,
      name: txResult.team.name,
      status: txResult.team.status,
      eventSlug: event.slug,
      eventName: event.name,
      feePaise: event.feePaise,
      currency: event.currency,
      memberCount: input.members.length,
      paymentReady: !txResult.isFreeEvent,
      isFree: txResult.isFreeEvent,
      confirmed: txResult.isFreeEvent,
      whatsappCommunityUrl: txResult.isFreeEvent
        ? sanitizeCommunityUrl(event.whatsappCommunityUrl)
        : null,
    },
    session: rotatedSession,
    user: txResult.user,
  };
}
