import { describe, expect, it } from "vitest";
import {
  deferOutOfQuietHours,
  getIstDayBoundsUtc,
  getIstParts,
  isDeadlineDayIst,
  isQuietHoursIst,
} from "@/lib/time";

describe("time helpers (Asia/Kolkata)", () => {
  it("extracts IST calendar parts accurately from UTC", () => {
    // 2027-02-26T18:30:00Z == 2027-02-27T00:00:00+05:30
    const date = new Date("2027-02-26T18:30:00.000Z");
    const parts = getIstParts(date);
    expect(parts.dateKey).toBe("2027-02-27");
    expect(parts.hour).toBe(0);
    expect(parts.minute).toBe(0);
  });

  it("detects IST quiet hours [22:00, 08:00)", () => {
    expect(isQuietHoursIst(new Date("2027-02-20T16:29:59.000Z"))).toBe(false); // 21:59:59 IST
    expect(isQuietHoursIst(new Date("2027-02-20T16:30:00.000Z"))).toBe(true); // 22:00:00 IST
    expect(isQuietHoursIst(new Date("2027-02-21T02:29:59.000Z"))).toBe(true); // 07:59:59 IST
    expect(isQuietHoursIst(new Date("2027-02-21T02:30:00.000Z"))).toBe(false); // 08:00:00 IST
  });

  it("defers late-night messages to next 08:00 IST", () => {
    // 2027-02-20 23:30 IST = 2027-02-20T18:00:00Z
    const deferred = deferOutOfQuietHours(new Date("2027-02-20T18:00:00.000Z"));
    expect(getIstParts(deferred).dateKey).toBe("2027-02-21");
    expect(getIstParts(deferred).hour).toBe(8);
    expect(getIstParts(deferred).minute).toBe(0);
  });

  it("defers early-morning messages to same-day 08:00 IST", () => {
    // 2027-02-21 05:15 IST = 2027-02-20T23:45:00Z
    const deferred = deferOutOfQuietHours(new Date("2027-02-20T23:45:00.000Z"));
    expect(getIstParts(deferred).dateKey).toBe("2027-02-21");
    expect(getIstParts(deferred).hour).toBe(8);
  });

  it("does not shift messages outside quiet hours", () => {
    const midday = new Date("2027-02-21T07:00:00.000Z"); // 12:30 IST
    expect(deferOutOfQuietHours(midday).getTime()).toBe(midday.getTime());
  });

  it("detects deadline day in IST and computes UTC day bounds", () => {
    const deadline = new Date("2027-02-22T18:29:59.000Z"); // 22 Feb 2027 23:59:59 IST
    expect(isDeadlineDayIst(new Date("2027-02-21T18:30:00.000Z"), deadline)).toBe(true); // 22 Feb 00:00 IST
    expect(isDeadlineDayIst(new Date("2027-02-21T18:29:59.000Z"), deadline)).toBe(false); // 21 Feb 23:59 IST

    const bounds = getIstDayBoundsUtc(deadline);
    expect(bounds.start.toISOString()).toBe("2027-02-21T18:30:00.000Z");
    expect(bounds.end.toISOString()).toBe("2027-02-22T18:30:00.000Z");
  });
});
