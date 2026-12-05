import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta

MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
DOC_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
NS = {"m": MAIN_NS, "r": DOC_REL_NS, "p": PKG_REL_NS}
DATE_HEADERS = {"Interview Date", "Date of Joining", "Date of Leaving"}


def column_number(cell_reference):
    letters = re.match(r"[A-Z]+", cell_reference).group(0)
    number = 0
    for letter in letters:
        number = number * 26 + ord(letter) - 64
    return number


def read_workbook(path):
    with zipfile.ZipFile(path) as workbook:
        workbook_xml = ET.fromstring(workbook.read("xl/workbook.xml"))
        relationships = ET.fromstring(workbook.read("xl/_rels/workbook.xml.rels"))
        targets = {item.attrib["Id"]: item.attrib["Target"] for item in relationships}
        sheet = workbook_xml.find("m:sheets/m:sheet", NS)
        if sheet is None:
            raise ValueError("The workbook contains no sheets.")
        target = targets[sheet.attrib[f"{{{DOC_REL_NS}}}id"]].lstrip("/")
        sheet_path = target if target.startswith("xl/") else f"xl/{target}"

        shared_strings = []
        if "xl/sharedStrings.xml" in workbook.namelist():
            strings_xml = ET.fromstring(workbook.read("xl/sharedStrings.xml"))
            shared_strings = [
                "".join(text.text or "" for text in item.findall(".//m:t", NS))
                for item in strings_xml.findall("m:si", NS)
            ]

        styles_xml = ET.fromstring(workbook.read("xl/styles.xml"))
        custom_formats = {
            int(item.attrib["numFmtId"]): item.attrib["formatCode"].lower()
            for item in styles_xml.findall("m:numFmts/m:numFmt", NS)
        }
        cell_formats = styles_xml.find("m:cellXfs", NS)
        date_styles = set()
        if cell_formats is not None:
            for index, cell_format in enumerate(cell_formats):
                format_id = int(cell_format.attrib.get("numFmtId", "0"))
                format_code = custom_formats.get(format_id, "")
                if format_id in range(14, 23) or (
                    "y" in format_code and ("d" in format_code or "m" in format_code)
                ):
                    date_styles.add(index)

        sheet_xml = ET.fromstring(workbook.read(sheet_path))
        rows = []
        for row in sheet_xml.findall("m:sheetData/m:row", NS):
            cells = {}
            for cell in row.findall("m:c", NS):
                cells[column_number(cell.attrib["r"])] = cell
            rows.append(cells)
        return rows, shared_strings, date_styles


def cell_value(cell, shared_strings, date_styles, is_date=False):
    cell_type = cell.attrib.get("t")
    if cell_type == "inlineStr":
        value = "".join(text.text or "" for text in cell.findall(".//m:t", NS)).strip()
        return value or None

    value_node = cell.find("m:v", NS)
    if value_node is None or value_node.text is None:
        return None
    raw = value_node.text.strip()
    if not raw:
        return None
    if cell_type == "s":
        value = shared_strings[int(raw)].strip()
        return value or None
    if is_date or int(cell.attrib.get("s", "0")) in date_styles:
        try:
            return (datetime(1899, 12, 30) + timedelta(days=float(raw))).date().isoformat()
        except ValueError:
            pass
    return raw or None


def parse_candidates(path):
    rows, shared_strings, date_styles = read_workbook(path)
    header_index = next(
        (
            index
            for index, row in enumerate(rows)
            if any(cell_value(cell, shared_strings, date_styles) == "S.No" for cell in row.values())
            and any(cell_value(cell, shared_strings, date_styles) == "Candidate Name" for cell in row.values())
        ),
        None,
    )
    if header_index is None:
        raise ValueError("Could not locate the recruitment column headers.")

    headers = {
        cell_value(cell, shared_strings, date_styles): column
        for column, cell in rows[header_index].items()
        if cell_value(cell, shared_strings, date_styles)
    }
    required_headers = {
        "S.No",
        "Candidate Name",
        "Gender",
        "Qualification",
        "Experience",
        "Status",
        "Pass out",
        "Age",
        "Location",
        "Interviewer",
        "Selection Category",
        "Interview Remarks",
        "Designation",
        "Interview Date",
        "Interview Location",
        "Department",
        "Section",
        "Joining Status",
        "Date of Joining",
        "Date of Leaving",
    }
    if not required_headers.issubset(headers):
        raise ValueError("The workbook is missing one or more expected recruitment columns.")

    classification_column = max(headers.values()) + 1
    candidates = []
    for row in rows[header_index + 1 :]:
        serial_value = cell_value(row[headers["S.No"]], shared_strings, date_styles) if headers["S.No"] in row else None
        if not serial_value:
            continue
        try:
            source_serial = int(float(serial_value))
        except ValueError as error:
            raise ValueError("A source S.No is not a valid integer.") from error

        candidate = {
            "sourceSerial": source_serial,
            "sourceMarker": cell_value(row[1], shared_strings, date_styles) if 1 in row else None,
            "employmentClassification": cell_value(row[classification_column], shared_strings, date_styles)
            if classification_column in row
            else None,
        }
        field_map = {
            "fullName": "Candidate Name",
            "gender": "Gender",
            "qualification": "Qualification",
            "experience": "Experience",
            "educationStatus": "Status",
            "passOutYear": "Pass out",
            "age": "Age",
            "location": "Location",
            "interviewer": "Interviewer",
            "selectionCategory": "Selection Category",
            "interviewRemarks": "Interview Remarks",
            "designation": "Designation",
            "interviewDate": "Interview Date",
            "interviewLocation": "Interview Location",
            "department": "Department",
            "section": "Section",
            "joiningStatus": "Joining Status",
            "dateOfJoining": "Date of Joining",
            "dateOfLeaving": "Date of Leaving",
        }
        for output_name, header in field_map.items():
            column = headers[header]
            candidate[output_name] = (
                cell_value(row[column], shared_strings, date_styles, header in DATE_HEADERS)
                if column in row
                else None
            )
        candidates.append(candidate)

    if not candidates:
        raise ValueError("No numbered recruitment records were found.")
    return candidates


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Provide the workbook path.")
    try:
        print(json.dumps(parse_candidates(sys.argv[1]), ensure_ascii=False))
    except Exception as error:
        print(f"Workbook parse failed: {error}", file=sys.stderr)
        raise SystemExit(1)
