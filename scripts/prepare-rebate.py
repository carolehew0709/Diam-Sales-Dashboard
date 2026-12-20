"""Validate the bilingual 2026 Rebate template and prepare private monthly facts."""
import calendar
import hashlib
import json
import math
from pathlib import Path
import sys
import openpyxl

path, destination = map(Path, sys.argv[1:])
book = openpyxl.load_workbook(path, data_only=True, read_only=True, keep_links=False)
customers = list(book["客户LIST分析"].values)
months = list(book["月度汇总数据"].values)
overview = list(book["累计Rebate Dashboard"].values)
if "2026" not in overview[1][1] or "2026" not in months[1][1]:
    raise ValueError("Unsupported reporting year")
mapping = {r[2].strip().casefold(): r[2:5] for r in customers[4:39]}
facts = {}
for entity, month, sales, team, rebate in (("DEHK",1,12,16,22),("DDC",2,11,14,20)):
    records = iter(book[entity].values)
    header = next(records)
    if [header[k] for k in (month,3,4,sales,team,rebate)] != [
        "Month","Customer Group","Customer","Divers in EUR" if entity=="DEHK" else "EUR","Sales Team","Rebate(EUR)"
    ]:
        raise ValueError(entity + " headers")
    for line, row in enumerate(records, 2):
        if not any(v is not None for v in row):
            continue
        m = list(calendar.month_abbr).index(row[month])
        customer, group, brand = mapping[row[4].strip().casefold()]
        if group != row[3] or not row[team] or not isinstance(row[rebate], (int,float)):
            raise ValueError((entity,line))
        key = (entity,m,row[team],customer)
        fact = facts.setdefault(key,dict(entity=entity,month=m,team=row[team],customer=customer,
                                         group=group,brand=brand,sales=None,value=0,count=0,missing=0))
        fact["count"] += 1
        fact["value"] += row[rebate]
        if row[sales] is None:
            print("Missing sales",entity,line)
            fact["missing"] += 1
        else:
            fact["sales"] = (fact["sales"] or 0) + row[sales]

rows = list(facts.values())
def check(scope, sales, rebate):
    for key, expected in (("sales",sales),("value",rebate)):
        actual = sum(r[key] or 0 for r in scope)
        if abs(actual-(expected or 0)) > 0.005:
            raise ValueError((key,actual,expected))

check(rows, overview[4][1], overview[4][3])
if sum(r["count"] for r in rows) != overview[4][7]:
    raise ValueError("Record count")
for r in months[5:17]:
    data = [a for a in rows if a["month"] == r[2]]
    check(data,r[3],r[4])
    if data:
        print(r[1],r[3],r[4])
for row in customers[4:39]:
    check([a for a in rows if a["customer"]==row[2]],row[5],row[6])
for row in customers[43:76]:
    check([a for a in rows if a["brand"]==row[2]],row[4],row[5])
for field, start, end in (("team",21,28),("group",32,38),("entity",42,44)):
    for row in months[start:end]:
        for m in range(1,13):
            total = sum(a["value"] for a in rows if a[field]==row[1] and a["month"]==m)
            if not math.isclose(total,row[m+1] or 0,abs_tol=.005):
                raise ValueError((field,row[1],m,total,row[m+1]))

content=path.read_bytes()
source=hashlib.sha256(content).hexdigest()
destination.mkdir(exist_ok=True,parents=True)
(destination/(source+".xlsx")).write_bytes(content)
(destination/"rebate.json").write_text(json.dumps(dict(year=2026,source=source,file=path.name,
    sheet="DEHK / DDC",rows=rows),ensure_ascii=False,allow_nan=False),encoding="utf8")
