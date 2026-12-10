import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  buildLeads,
  detectColumns,
  normalizeUsPhone,
  readSheet,
  readSheets,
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

  it("finds the header row after title rows and reads every sheet", () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ["Preencha as colunas amarelas a cada contato.", ""],
        [],
        ["#", "Empresa", "Cidade", "Telefone", "Contato"],
        ["1", "Alpha Co", "Atlanta", "+1 770-451-8171", "Ana"],
      ]),
      "Melissa",
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([
        ["Leads da semana"],
        ["", "", ""],
        ["Empresa", "Telefone"],
        ["Beta Co", "404-555-1234"],
        ["Alpha Co", "7704518171"],
      ]),
      "Jose",
    );
    const buffer = XLSX.write(workbook, {
      type: "buffer",
      bookType: "xlsx",
    }) as Buffer;

    const sheets = readSheets(buffer, "leads.xlsx");
    expect(sheets).toHaveLength(2);
    expect(sheets[0].headers).toContain("Telefone");
    expect(sheets[0].rows[0]).toContain("+1 770-451-8171");
    const mapping = detectColumns(sheets[0].headers);
    expect(mapping.phone).toBe("Telefone");
    expect(buildLeads(sheets[0], mapping).leads).toHaveLength(1);
    expect(buildLeads(sheets[1], detectColumns(sheets[1].headers)).leads).toHaveLength(2);
  });
});
