import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  buildLeads,
  detectColumns,
  normalizeUsPhone,
  readSheet,
} from "../lead-import";

describe("lead import", () => {
  it("normalizes US phone numbers to E.164", () => {
    expect(normalizeUsPhone("(404) 555-1234")).toBe("+14045551234");
    expect(normalizeUsPhone("4045551234")).toBe("+14045551234");
    expect(normalizeUsPhone("+1 404 555 1234")).toBe("+14045551234");
    expect(normalizeUsPhone("14045551234")).toBe("+14045551234");
    expect(normalizeUsPhone("404-555-1234 ext 2")).toBe("+14045551234");
    expect(normalizeUsPhone("12345")).toBeNull();
    expect(normalizeUsPhone("")).toBeNull();
    expect(normalizeUsPhone(null)).toBeNull();
  });

  it("reads a Portuguese CSV and builds deduped leads", () => {
    const csv =
      "Nome,Empresa,Telefone,Cidade,Servico\n" +
      "Ana Silva,ACME,(404) 555-1234,Atlanta,Deep Clean\n" +
      "Bob,ACME2,404-555-9999,Marietta,Move Out\n" +
      "Dup,ACME,4045551234,Atlanta,Deep Clean\n" +
      "Bad,ACME,12345,Atlanta,Deep Clean\n";
    const sheet = readSheet(Buffer.from(csv, "utf8"), "leads.csv");
    const mapping = detectColumns(sheet.headers);
    expect(mapping.phone).toBe("Telefone");
    expect(mapping.name).toBe("Nome");
    expect(mapping.company).toBe("Empresa");

    const { leads, skipped } = buildLeads(sheet, mapping);
    expect(leads.map((lead) => lead.phone)).toEqual([
      "+14045551234",
      "+14045559999",
    ]);
    expect(leads[0]).toMatchObject({
      name: "Ana Silva",
      company: "ACME",
      city: "Atlanta",
      service: "Deep Clean",
    });
    expect(skipped).toBe(2);
  });

  it("reads an Excel file with English headers", () => {
    const data = [
      ["Company", "Phone Number", "Contact", "City"],
      ["North Co", "(470) 555-0101", "Carla", "Roswell"],
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet(data),
      "Leads",
    );
    const buffer = XLSX.write(workbook, {
      type: "buffer",
      bookType: "xlsx",
    }) as Buffer;

    const sheet = readSheet(buffer, "leads.xlsx");
    const mapping = detectColumns(sheet.headers);
    expect(mapping.phone).toBe("Phone Number");
    expect(mapping.company).toBe("Company");
    expect(mapping.name).toBe("Contact");

    const { leads } = buildLeads(sheet, mapping);
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({
      name: "Carla",
      company: "North Co",
      phone: "+14705550101",
      city: "Roswell",
    });
  });
});
