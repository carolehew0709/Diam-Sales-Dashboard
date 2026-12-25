import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { CFB } from "xlsx";
import { validateEngineeringWorkbookArchive } from "../lib/engineering-archive";
import { extractEngineeringPhotos } from "../lib/engineering-photos";

const relationshipsNamespace =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const drawingNamespace =
  "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const drawingMainNamespace =
  "http://schemas.openxmlformats.org/drawingml/2006/main";
const worksheetNamespace =
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const sheetName = "Synthetic project details";

function archive(parts: Record<string, Buffer | string>) {
  const zip = CFB.utils.cfb_new();
  for (const [path, data] of Object.entries(parts))
    CFB.utils.cfb_add(zip, path, Buffer.from(data));
  return CFB.write(zip, {
    type: "buffer",
    fileType: "zip",
    compression: true,
  }) as Buffer;
}

function relation(id: string, type: string, target: string, external = false) {
  return `<Relationship Id="${id}" Type="${relationshipsNamespace}/${type}" Target="${target}"${external ? ' TargetMode="External"' : ""}/>`;
}

function relationPart(...entries: string[]) {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries.join("")}</Relationships>`;
}

function picture(id: string, name = "Photo") {
  return `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="${name}"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${id}"/></xdr:blipFill></xdr:pic>`;
}

function marker(tag: "from" | "to", row: number, column: number, offset = 0) {
  return `<xdr:${tag}><xdr:col>${column - 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row - 1}</xdr:row><xdr:rowOff>${offset}</xdr:rowOff></xdr:${tag}>`;
}

function floating(
  row: number,
  col: number,
  end: number,
  offset: number,
  id = "local",
) {
  return `<xdr:twoCellAnchor>${marker("from", row, col)}${marker("to", end, col, offset)}${picture(id)}</xdr:twoCellAnchor>`;
}

function inline(cell: string, name: string) {
  return `<c r="${cell}" t="e"><f>_xlfn.DISPIMG(&quot;${name}&quot;,1)</f><v>#NAME?</v></c>`;
}

test("engineering photos keep exact in-cell and floating row ownership and review ambiguous sources", async () => {
  const original = await sharp({
    create: { width: 1700, height: 850, channels: 3, background: "navy" },
  })
    .png()
    .toBuffer();
  const bytes = archive({
    "xl/workbook.xml": `<workbook xmlns="${worksheetNamespace}" xmlns:r="${relationshipsNamespace}"><sheets><sheet name="${sheetName}" r:id="detail"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": relationPart(
      relation("detail", "worksheet", "worksheets/sheet3.xml"),
      relation("cells", "cellImage", "cellimages.xml"),
    ),
    "xl/worksheets/sheet3.xml": `<worksheet xmlns="${worksheetNamespace}" xmlns:r="${relationshipsNamespace}"><sheetFormatPr defaultRowHeight="20"/><sheetData>
      <row r="4">${inline("E4", "inline")}</row>
      <row r="5">${inline("D5", "inline")}${inline("F5", "inline")}</row>
      <row r="7">${inline("E7", "inline")}</row>
      <row r="8" hidden="1"><c r="F8" vm="1" t="e"><v>#VALUE!</v></c></row>
      <row r="9">${inline("E9", "external")}</row>
      <row r="10">${inline("E10", "bad")}</row>
    </sheetData><drawing r:id="pictures"/></worksheet>`,
    "xl/worksheets/_rels/sheet3.xml.rels": relationPart(
      relation("pictures", "drawing", "../drawings/drawing2.xml"),
    ),
    "xl/cellimages.xml": `<cellImages xmlns:r="${relationshipsNamespace}" xmlns:xdr="${drawingNamespace}" xmlns:a="${drawingMainNamespace}">
      <cellImage>${picture("local", "inline")}</cellImage>
      <cellImage>${picture("network", "external")}</cellImage>
      <cellImage>${picture("nonimage", "bad")}</cellImage>
    </cellImages>`,
    "xl/_rels/cellimages.xml.rels": relationPart(
      relation("local", "image", "media/image.png"),
      relation(
        "network",
        "image",
        "https://example.invalid/no-request.png",
        true,
      ),
      relation("nonimage", "image", "media/bad.png"),
    ),
    "xl/drawings/drawing2.xml": `<xdr:wsDr xmlns:r="${relationshipsNamespace}" xmlns:xdr="${drawingNamespace}" xmlns:a="${drawingMainNamespace}">
      ${floating(5, 5, 5, 12000)}
      ${floating(6, 6, 7, 0)}
      ${floating(8, 5, 8, 12000)}
      ${floating(9, 5, 10, 12000)}
      <xdr:oneCellAnchor>${marker("from", 11, 5)}<xdr:ext cy="127000"/>${picture("local")}</xdr:oneCellAnchor>
      ${floating(12, 5, 12, 12000, "traversal")}
      ${floating(13, 5, 13, 12000)}
    </xdr:wsDr>`,
    "xl/drawings/_rels/drawing2.xml.rels": relationPart(
      relation("local", "image", "../media/image.png"),
      relation("traversal", "image", "../../../media/image.png"),
    ),
    "xl/media/image.png": original,
    "xl/media/bad.png": "This is not an image.",
  });

  const result = await extractEngineeringPhotos(
    bytes,
    sheetName,
    [5, 6],
    new Set([4, 5, 6, 8, 9, 10, 11, 12]),
  );
  assert.deepEqual(
    result.photos.map(({ row, cell, kind }) => [row, cell, kind]),
    [
      [4, "E4", "inline"],
      [5, "F5", "inline"],
      [5, "E5", "floating"],
      [6, "F6", "floating"],
      [11, "E11", "floating"],
    ],
  );
  assert.deepEqual(
    result.reviews.map(({ cell, reason }) => [cell, reason]),
    [
      ["D5", "unassigned"],
      ["E7", "unassigned"],
      ["F8", "unreadable"],
      ["E9", "unreadable"],
      ["E8", "ambiguous"],
      ["E9", "ambiguous"],
      ["E12", "unreadable"],
      ["E13", "unassigned"],
      ["E10", "unreadable"],
    ],
  );
  assert.equal(new Set(result.photos.map(({ id }) => id)).size, 1);
  const { bytes: preview, thumbnail, mimeType } = result.photos[0];
  assert.equal(mimeType, "image/webp");
  assert.equal((await sharp(preview).metadata()).width, 1600);
  assert.equal((await sharp(thumbnail).metadata()).width, 256);
});

test("Excel in-cell photos follow rich value bindings, typed fields and internal links in the exact source cell", async () => {
  const png = (width: number) =>
    sharp({
      create: { width, height: 12, channels: 3, background: "navy" },
    })
      .png()
      .toBuffer();
  const richNamespace =
    "http://schemas.microsoft.com/office/spreadsheetml/2017/richdata";
  const cell = (address: string, vm: number) =>
    `<c r="${address}" t="e" vm="${vm}"><v>#VALUE!</v></c>`;
  const bytes = archive({
    "xl/workbook.xml": `<workbook xmlns="${worksheetNamespace}" xmlns:r="${relationshipsNamespace}"><sheets><sheet name="${sheetName}" r:id="detail"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": relationPart(
      relation("detail", "worksheet", "worksheets/sheet2.xml"),
      relation("metadata", "sheetMetadata", "metadata.xml"),
      relation("values", "rdRichValue", "richData/values.xml"),
      relation("schema", "rdRichValueStructure", "richData/structures.xml"),
      relation("links", "richValueRel", "richData/links.xml"),
    ),
    "xl/worksheets/sheet2.xml": `<worksheet xmlns="${worksheetNamespace}"><sheetData>
      <row r="4">${cell("D4", 1)}${cell("E4", 2)}</row>
      <row r="5">${cell("D5", 1)}${cell("E5", 3)}</row>
      <row r="6">${cell("D6", 4)}${cell("E6", 5)}</row>
      <row r="7">${cell("D7", 6)}${cell("E7", 0)}</row>
      <row r="8">${cell("D8", 1)}${cell("E9", 1)}</row>
    </sheetData></worksheet>`,
    "xl/metadata.xml": `<metadata xmlns="${worksheetNamespace}" xmlns:rd="${richNamespace}">
      <metadataTypes><metadataType name="XLDAPR"/><metadataType name="XLRICHVALUE"/></metadataTypes>
      <futureMetadata name="XLRICHVALUE">
        ${[1, 0, 3, 2].map((i) => `<bk><extLst><ext><rd:rvb i="${i}"/></ext></extLst></bk>`).join("")}
      </futureMetadata>
      <valueMetadata>
        <bk><rc t="2" v="2"/></bk><bk><rc t="2" v="0"/></bk>
        <bk><rc t="1" v="2"/></bk><bk><rc t="2" v="1"/></bk>
        <bk><rc t="2" v="3"/></bk><bk><rc t="2" v="2"/><rc t="2" v="0"/></bk>
      </valueMetadata>
    </metadata>`,
    "xl/richData/structures.xml": `<rvStructures xmlns="${richNamespace}">
      <s t="_other"><k n="_rvRel:LocalImageIdentifier" t="i"/></s>
      <s t="_localImage"><k n="CalcOrigin" t="i"/><k n="_rvRel:LocalImageIdentifier" t="i"/></s>
    </rvStructures>`,
    "xl/richData/values.xml": `<rvData xmlns="${richNamespace}">
      <rv s="0"><v>1</v></rv><rv s="1"><v>2</v><v>1</v></rv>
      <rv s="1"><v>1</v><v>0</v></rv><rv s="1"><v>1</v><v>2</v></rv>
    </rvData>`,
    "xl/richData/links.xml": `<richValueRels xmlns="http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel" xmlns:r="${relationshipsNamespace}">
      <rel r:id="external"/><rel r:id="second"/><rel r:id="first"/>
    </richValueRels>`,
    "xl/richData/_rels/links.xml.rels": relationPart(
      relation("first", "image", "../media/red.png"),
      relation("second", "image", "../media/blue.png"),
      relation("external", "image", "../media/red.png", true),
    ),
    "xl/media/red.png": await png(12),
    "xl/media/blue.png": await png(20),
  });
  const { photos, reviews } = await extractEngineeringPhotos(
    bytes,
    sheetName,
    [4, 5],
    new Set([4, 5, 6, 7, 9]),
  );
  assert.deepEqual(
    photos.map(({ cell, row, kind }) => [cell, row, kind]),
    [
      ["D4", 4, "inline"],
      ["E4", 4, "inline"],
      ["D5", 5, "inline"],
    ],
  );
  assert.equal((await sharp(photos[0].bytes).metadata()).width, 12);
  assert.equal((await sharp(photos[1].bytes).metadata()).width, 20);
  assert.equal(photos[0].id, photos[2].id);
  assert.deepEqual(reviews, [
    { cell: "E5", reason: "unreadable" }, // Non-rich metadata type.
    { cell: "D6", reason: "unreadable" }, // Non-image rich value.
    { cell: "E6", reason: "unreadable" }, // External target.
    { cell: "D7", reason: "unreadable" }, // Conflicting bindings.
    { cell: "E7", reason: "unreadable" }, // Invalid metadata index.
    { cell: "D8", reason: "unassigned" }, // No attributable project.
    { cell: "E9", reason: "unassigned" }, // Contradictory row evidence.
  ]);
});

test("engineering workbook preflight rejects invalid archives and mismatched or excessive declared inflation", () => {
  assert.throws(
    () =>
      validateEngineeringWorkbookArchive(Buffer.from("not an Excel workbook")),
    /Invalid or unsupported/,
  );
  const valid = archive({
    "xl/workbook.xml": "<workbook>" + "x".repeat(500) + "</workbook>",
  });
  validateEngineeringWorkbookArchive(valid);
  const directory = valid.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  const local = valid.readUInt32LE(directory + 42);
  const mismatched = Buffer.from(valid);
  mismatched.writeUInt32LE(10, local + 22);
  mismatched.writeUInt32LE(10, directory + 24);
  assert.throws(
    () => validateEngineeringWorkbookArchive(mismatched),
    /Invalid or unsupported/,
  );
  const excessive = Buffer.from(valid);
  excessive.writeUInt32LE(65 * 1024 * 1024, directory + 24);
  assert.throws(
    () => validateEngineeringWorkbookArchive(excessive),
    /Invalid or unsupported/,
  );
});
