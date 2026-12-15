import * as XLSX from "xlsx";
import { writeFileSync, mkdirSync } from "node:fs";
import { candidate } from "../lib/demo-data.mjs";

// The team's columns: 30 new Pune leads, plus 2 duplicates and 2 invalid rows to exercise validation.
// The dropdown values are placeholders; the app reads whatever the uploaded sheet contains.
const STATUS = ["Yes - Interested", "Call Back Later", "No", "Not Reachable", "Selected"];
const SOURCES = ["Naukri", "LinkedIn", "Referral", "Walk-in", "Job Fair"];
const ROLES = ["Software Engineer", "Sales Executive", "HR Associate", "Data Analyst", "Support Specialist", "Marketing Executive"];
const LOCATIONS = ["Pune", "Mumbai", "Bangalore", "Hyderabad", "Delhi"];

const row = (c) => ({ "Date Added": "", "Source": c.source, "Candidate Name": c.candidate_name, "Phone No.": c.phone,
  "Email ID": c.email, "Hiring Location": c.location, "Role": c.job_role, "Calling Status": "", "Reason if NO": "" });
const rows = Array.from({ length: 30 }, (_, i) => row(candidate(500 + i, "Pune")));
rows.push(row(candidate(500, "Pune")));                                  // repeated within the file
rows.push(row(candidate(0, "Pune")));                                    // already on the platform
rows.push({ ...row(candidate(600, "Pune")), "Candidate Name": "" });     // missing name
rows.push({ ...row(candidate(601, "Pune")), "Phone No.": "12345" });     // bad phone

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Leads");
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ROLES.map((r, i) => [r, LOCATIONS[i] ?? ""])), "Lists");

// SheetJS cannot write dropdowns, so add them to the sheet's XML.
const zip = XLSX.CFB.read(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }), { type: "buffer" });
const sheet = XLSX.CFB.find(zip, "/xl/worksheets/sheet1.xml");
const rule = (col, formula) => `<dataValidation type="list" allowBlank="1" sqref="${col}2:${col}1000"><formula1>${formula}</formula1></dataValidation>`;
const validations = '<dataValidations count="4">' + rule("B", `"${SOURCES.join(",")}"`) + rule("F", "Lists!$B$1:$B$5") +
  rule("G", "Lists!$A$1:$A$6") + rule("H", `"${STATUS.join(",")}"`) + "</dataValidations>";
sheet.content = Buffer.from(Buffer.from(sheet.content).toString("utf8").replace("</sheetData>", "</sheetData>" + validations));
sheet.size = sheet.content.length;

mkdirSync("public", { recursive: true });
writeFileSync("public/sample-pune-leads.xlsx", XLSX.CFB.write(zip, { fileType: "zip", type: "buffer" }));
console.log("Wrote public/sample-pune-leads.xlsx");
