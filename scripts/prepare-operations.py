"""Prepare the 2026 operations workbooks in a private directory for review."""
import calendar
import hashlib
import json
import sys
from pathlib import Path
from numbers import Real
from math import isclose
import openpyxl

def number(v):
    if not isinstance(v, Real):
        raise ValueError(f"Missing or invalid numeric cache: {v!r}")
    return v

def check(a, b):
    if not isclose(a, number(b), abs_tol=.01):
        raise ValueError(f"Control mismatch {a} versus {b}")

def records(sheet):
    return list(sheet.iter_rows(min_row=2, values_only=True))

def output(key, rows, tab):
    for m in sorted(set(r['month'] for r in rows)):
        part = [r for r in rows if r['month']==m]
        value = sum(r['value'] or 0 for r in part)
        qty = sum(r['quantity'] or 0 for r in part)
        print(key,m,len(part),round(value,2),qty)
        if key.startswith('transit'):
            col = 2 if key=='transitDDC' else 10
            ctrl = controls[m+18]
            check(value, number(ctrl[col])*10000)
            check(qty, ctrl[col+2])
        if key=='stock':
            ctrl = controls[m-6]
            check(value, number(ctrl[1])*10000)
            check(qty,ctrl[3])
            check(sum(r['value'] for r in part if r['band']>=2), number(ctrl[6])*10000)
    result=dict(year=2026,file=p.name,sheet=tab,source=hashlib.sha256(p.read_bytes()).hexdigest(),rows=rows)
    (dest/(key+'.json')).write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')), encoding='utf8')

dest = Path(sys.argv[1])
for i,filename in enumerate(sys.argv[2:]):
    p=Path(filename)
    book=openpyxl.load_workbook(p,data_only=True,read_only=True,keep_links=False)
    if i==0:
        tab='源数据'
        rows=[]
        for j,r in enumerate(records(book[tab]),2):
            if r[2]!=2026 or r[4]!=r[1].strftime('%Y-%m') or not r[15]:
                raise ValueError(j)
            rows.append(dict(month=r[1].month,team=r[6] or '未分配',brand=r[15],value=number(r[10]),quantity=1,billed=number(r[11])))
        check(sum(r['value'] for r in rows),book['汇总']['K11'].value)
        check(sum(r['billed'] for r in rows),book['汇总']['K22'].value)
        output('freight',rows,tab)
    else:
        controls=list(book['月度看板' if i==1 else '汇总数据'].values)
        for key,tab,calc in ([('transitDDC','DDC明细','计算DDC'),('transitDEHK','DEHK原始数据','计算DEHK')] if i==1 else [('stock','原始数据','计算底稿')]):
            rows=[]
            aux=records(book[calc])
            for j,r in enumerate(records(book[tab])):
                c=aux[j]
                m=list(calendar.month_abbr).index(r[0])
                if c[0] is None: raise ValueError(j)
                if i==2:
                    if r[0]!=c[0]: raise ValueError(j)
                    band=['0-90天','91-180天','181-270天','271-365天','>365天'].index(r[9])
                    row=dict(team=r[13],brand=r[2],sku=str(r[4]),name=r[5],warehouse=r[7],lot=r[8],line=j+2,
                             days=number(c[7]),band=band,issue=[k for k in (10,11,12,13,44) if number(c[k])],quantity=r[10],value=number(r[11]))
                else:
                    d=key=='transitDDC'
                    age=number(c[1 if d else 0])
                    row=dict(team=r[10 if d else 11],brand=r[3 if d else 6],doc=str(r[4 if d else 2]),days=age,
                             band=sum(age>t for t in (30,60,90,180,365)),quantity=r[7 if d else 8],value=r[9 if d else 10])
                    if d: row['sku']=str(r[5])
                for k in ('quantity','value'):
                    if row[k] is not None: number(row[k])
                rows.append(dict(month=m,**row))
            output(key,rows,tab)
    book.close()
