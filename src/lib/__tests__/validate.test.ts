import { describe, expect, it } from "vitest";
import { checkPhone, checkPostcode, friendlyDbError } from "../validate";

describe("validation helpers", () => {
  it("tidies UK phone numbers", () => {
    expect(checkPhone("07700900123").value).toBe("07700 900123");
    expect(checkPhone("+44 7700 900123").value).toBe("07700 900123");
    expect(checkPhone("01214960000").value).toBe("0121 496 0000");
    expect(checkPhone("02079460000").value).toBe("020 7946 0000");
    expect(checkPhone("12").error).toBeTruthy();
  });
  it("formats postcodes", () => {
    expect(checkPostcode("b120aa").value).toBe("B12 0AA");
    expect(checkPostcode("nope").error).toBeTruthy();
  });
  it("passes database rule messages through", () => {
    expect(friendlyDbError({ code: "P0001", message: "Enter the customer's name" })).toBe("Enter the customer's name.");
    expect(friendlyDbError({ code: "XX000", message: "internal" })).toMatch(/Something went wrong/);
  });
});
