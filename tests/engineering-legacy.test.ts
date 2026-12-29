import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { parseLegacyTeam, type WorkbookInput } from "../lib/engineering-legacy";
import {
  applyProjectReferences,
  readProjectReferences,
} from "../lib/engineering-references";
import {
  engineeringItems,
  engineeringProjects,
  filterEngineeringItems,
} from "../lib/engineering";

function workbook(
  fileName: string,
  sheets: Record<string, XLSX.WorkSheet>,
): WorkbookInput {
  const book = XLSX.utils.book_new();
  for (const [name, sheet] of Object.entries(sheets))
    XLSX.utils.book_append_sheet(book, sheet, name);
  return {
    fileName,
    bytes: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  };
}
const header = ["工程师", "项目号", "项目名称", "项目类别", null, "项目/照片"];

function legacy(
  name: string,
  progress: string,
  due: string,
  risk: string,
  action: string,
) {
  const store = name === "整店";
  const active = XLSX.utils.aoa_to_sheet([
    [],
    [],
    [],
    header,
    [],
    ["Owner", "ABC001", "Work"],
  ]);
  for (const [address, value] of Object.entries({
    [progress + "4"]: "项目进度",
    [progress + "6"]: "Update",
    [due + (name === "BBW在做项目清单" ? 5 : 4)]:
      due === "M" ? "项目完成时间" : "出货时间",
    [risk + "4"]: "风险预估",
    [action + "4"]: "解决方案/需求/资源",
    [due + "6"]: "2026-12-30",
  }))
    XLSX.utils.sheet_add_aoa(active, [[value]], { origin: address });
  const archive = XLSX.utils.aoa_to_sheet([
    ...(store ? [[], [], []] : []),
    [...header, null, null, store ? "项目实际完成时间" : "项目结案时间"],
    [],
    ["Owner", "ABC002", null, null, null, null, null, null, "2026-12-20"],
    ["Owner", "XYZ003", null, null, null, null, null, null, ""],
  ]);
  return workbook((store ? "整店" : "ELC") + name + ".xlsx", {
    [name]: active,
    [store ? "已完成项目" : "已结案或已暂停项目"]: archive,
  });
}

test("legacy ELC assembles five layouts without counting shared numbers or ambiguous closure twice", async () => {
  const files = [
    legacy("MAC", "S", "M", "T", "U"),
    legacy("MAC on going", "L", "K", "M", "N"),
    legacy("TFO on going", "S", "M", "T", "U"),
    legacy("TR on going", "I", "H", "J", "K"),
    legacy("BBW在做项目清单", "T", "M", "U", "V"),
  ];
  await assert.rejects(parseLegacyTeam(files.slice(1), "elc", "2026-12-28"));
  await assert.rejects(
    parseLegacyTeam([...files.slice(1), files[1]], "elc", "2026-12-28"),
  );
  const { snapshot } = await parseLegacyTeam(files, "elc", "2026-12-28");
  const items = engineeringItems([snapshot], "2026-12-29");
  assert.equal(new Set(items.map((i) => i.row.id)).size, 15);
  assert.equal(engineeringProjects(items).length, 2);
  assert.equal(
    items.filter(
      (i) => i.row.weeklyUpdate === "Update" && i.countdown.days === 1,
    ).length,
    5,
  );
  assert.equal(filterEngineeringItems(items, { view: "completed" }).length, 5);
  assert.equal(
    filterEngineeringItems(items, {
      view: "team",
      metric: { by: "sourceReview", value: "review" },
    }).length,
    5,
  );
});

test("store archive, full job matching, brand prefixes and Sales field isolation", async () => {
  const { snapshot } = await parseLegacyTeam(
    [legacy("整店", "S", "M", "W", "X")],
    "store",
    "2026-12-28",
  );
  const brands = workbook("brands.xlsx", {
    品牌: XLSX.utils.aoa_to_sheet([
      [],
      ["前三码", null, "名称-中文", "名称-英文"],
      ["ABC", null, "甲", "Example"],
    ]),
  });
  const sales = workbook("sales.xlsx", {
    重点项目: XLSX.utils.aoa_to_sheet([
      [],
      [
        null,
        null,
        null,
        null,
        "Job Number",
        null,
        null,
        null,
        null,
        null,
        "Project Name",
      ],
      [
        null,
        null,
        null,
        null,
        "abc001",
        null,
        null,
        null,
        null,
        null,
        "Private Sales name",
      ],
      [null, null, null, null, "ABC001"],
      [null, null, null, null, "ABC002X"],
    ]),
  });
  const refs = readProjectReferences(brands, sales);
  applyProjectReferences(snapshot, refs);
  const items = engineeringItems([snapshot], "2026-12-29");
  assert.equal(filterEngineeringItems(items, { view: "key" }).length, 1);
  assert.deepEqual(items[0].row.keyProjectRows, [3, 4]);
  assert.equal(items[1].row.brand?.zh, "甲");
  assert.equal(items[2].row.completedDate, null);
  assert.equal(items[2].countdown.status, "completed");
  assert(!JSON.stringify(snapshot).includes("Private Sales name"));
});
