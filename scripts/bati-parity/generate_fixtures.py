#!/usr/bin/env python3
"""Generate golden parity fixtures for the BATI scoring engine.

Fills the Backspace BATI workbook with scenario inputs, recalculates it with
LibreOffice (xlsx skill recalc.py) and records what the workbook's *working*
calculation cells produce. The final score is assembled from those cells because
the Executive Dashboard's own BATI Raw/Final cells do not compute in v1.2 (see
docs/bati-scoring-notes.md, finding F1).

Usage: generate_fixtures.py <workbook.xlsx> <out_dir> [scenario ...]
"""
import json, random, shutil, subprocess, sys, tempfile, os, datetime as dt
from openpyxl import load_workbook

RECALC = os.environ.get("RECALC", "/mnt/skills/public/xlsx/scripts/recalc.py")
FUTURE, PAST = dt.date(2099, 1, 1), dt.date(2000, 1, 1)
AS_OF = "2026-12-06"
FORM_OFF = 3  # engine row 4 == input-form row 7

def roster(wb):
    ce = wb["BATI Control Engine"]
    return [dict(controlId=ce.cell(r, 1).value, serviceCode=ce.cell(r, 2).value,
                 riskClass=ce.cell(r, 6).value, critical=ce.cell(r, 8).value == "Yes")
            for r in range(4, 124)]

def build(name, controls):
    rng = random.Random(name)
    sc = dict(name=name, sector="Banking", testingReliability=0.8,
              oas=dict(monitoring=75, incident=75, remediation=75, management=75), responses=[])
    sectors = {"mixed-psp": "PSP", "mixed-dcp": "DCP / Digital Lending", "mixed-mfi": "MFI",
               "mixed-insurtech": "InsurTech", "mixed-fintech": "FinTech", "mixed-enterprise": "Enterprise"}
    if name in sectors: sc["sector"] = sectors[name]
    if not (name.startswith("all-max") or name.endswith("high-raw")):
        sc["testingReliability"] = rng.choice([0.5, 0.65, 0.8, 0.95])
        sc["oas"] = {k: rng.choice([40, 55, 70, 85, 100]) for k in sc["oas"]}
    if name == "all-max-enterprise": sc["sector"] = "Enterprise"
    crit_ids = [c["controlId"] for c in controls if c["critical"]]
    for c in controls:
        crit = c["critical"]
        r = dict(controlId=c["controlId"], applicability="Yes", score=None, evidenceScore=None,
                 testResult=None, dueDate=FUTURE.isoformat())
        if name.startswith("all-max") or name.endswith("high-raw"):
            r.update(score=4, evidenceScore=4, testResult="Pass")
        else:
            if not crit and rng.random() < 0.12: r["applicability"] = "No"
            if r["applicability"] == "Yes":
                r["score"] = rng.choice([2, 3, 3, 4, 4] if crit else [0, 1, 2, 2, 3, 3, 4, 4])
                r["testResult"] = rng.choice(["Pass", "Partial", "Not Tested"])
                if rng.random() < 0.7: r["evidenceScore"] = rng.choice([0, 1, 2, 3, 4, 4])
                if not crit and rng.random() < 0.3: r["dueDate"] = PAST.isoformat()
        sc["responses"].append(r)
    byid = {r["controlId"]: r for r in sc["responses"]}
    if name == "gate-zero-critical":
        byid[crit_ids[3]].update(score=0)
    elif name == "gate-failed-test":
        byid[crit_ids[5]].update(score=3, testResult="Fail")
    elif name == "review-two-critical":
        byid[crit_ids[1]].update(score=1); byid[crit_ids[9]].update(score=1)
    elif name == "review-two-high-raw":
        byid[crit_ids[2]].update(score=1); byid[crit_ids[11]].update(score=1)
    elif name == "overdue-high-raw":
        byid[crit_ids[4]].update(dueDate=PAST.isoformat())
    elif name == "review-one-critical":
        byid[crit_ids[1]].update(score=1)
    elif name == "overdue-critical":
        byid[crit_ids[7]].update(dueDate=PAST.isoformat())
    elif name == "partial-unscored-noncritical":
        n = 0
        for c in controls:
            r = byid[c["controlId"]]
            if not c["critical"] and r["applicability"] == "Yes" and n < 30:
                r.update(score=None, testResult=None, evidenceScore=None); n += 1
    return sc

def fill(wb, sc):
    wb["BATI Executive Dashboard"]["B4"] = sc["sector"]
    form, reg, qa = wb["Assessment Input Form"], wb["Evidence Register"], wb["BATI Evidence QA"]
    ev = 0
    for i, r in enumerate(sc["responses"]):
        row = 7 + i
        form.cell(row, 8).value = "Yes" if r["applicability"] == "Yes" else "No"
        if r["score"] is not None: form.cell(row, 9).value = r["score"]
        if r["testResult"]: form.cell(row, 11).value = r["testResult"]
        form.cell(row, 14).value = dt.date.fromisoformat(r["dueDate"])
        if r["evidenceScore"] is not None:
            ev += 1; eid = f"EV-{ev:04d}"
            form.cell(row, 10).value = eid
            reg.cell(1 + ev, 2).value = r["controlId"]
            reg.cell(1 + ev, 14).value = r["evidenceScore"]
    qa["B9"] = sc["testingReliability"]
    for k, cell in zip(["monitoring", "incident", "remediation", "management"], ["C20", "C21", "C22", "C23"]):
        qa[cell] = sc["oas"][k]

def extract(wb, sc):
    ce, ss, qa, ed = (wb["BATI Control Engine"], wb["BATI Service Scores"],
                      wb["BATI Evidence QA"], wb["BATI Executive Dashboard"])
    rows, num, den, enm = [], 0.0, 0.0, 0.0
    for r in range(4, 124):
        g = lambda c: ce.cell(r, c).value
        rows.append(dict(controlId=g(1), weightedDenominator=g(22), cesContribution=g(18),
                         easContribution=g(19), gateFlag=g(20) or "", overdueCritical=(g(21) == "YES")))
        if g(10) == "Yes": num += g(18); enm += g(19); den += g(22)
    ces = 100 * num / den if den else 0.0
    eas = 100 * enm / den if den else 0.0
    oas = qa["C25"].value
    raw = 0.7 * ces + 0.2 * eas + 0.1 * oas
    cap = ed["B20"].value
    services = [dict(code=ss.cell(r, 1).value, applicableCount=ss.cell(r, 5).value, ces=ss.cell(r, 6).value,
                     eas=ss.cell(r, 7).value, combined=ss.cell(r, 8).value) for r in range(4, 14)]
    dims = [dict(name=ss.cell(r, 1).value, ces=ss.cell(r, 3).value, eas=ss.cell(r, 4).value,
                 combined=ss.cell(r, 5).value) for r in range(19, 24)]
    return dict(ces=ces, eas=eas, oas=oas, raw=raw, cap=cap, final=min(raw, cap),
                confidence=dict(coverage=qa["B6"].value, independent=qa["B7"].value, freshness=qa["B8"].value,
                                testing=qa["B9"].value, index=qa["B14"].value, label=qa["B15"].value),
                trustGap=ces - eas, services=services, dimensions=dims, controls=rows,
                gateFlags=sum(1 for x in rows if x["gateFlag"] == "GATE"),
                reviewFlags=sum(1 for x in rows if x["gateFlag"] == "REVIEW"),
                overdueCritical=sum(1 for x in rows if x["overdueCritical"]))

ALL = ["all-max-banking", "all-max-enterprise", "mixed-banking", "mixed-psp", "mixed-dcp", "mixed-mfi",
       "mixed-insurtech", "mixed-fintech", "mixed-enterprise", "gate-zero-critical", "gate-failed-test",
       "review-two-critical", "review-one-critical", "overdue-critical", "review-two-high-raw", "overdue-high-raw", "partial-unscored-noncritical"]

def main():
    src, out = sys.argv[1], sys.argv[2]
    names = sys.argv[3:] or ALL
    os.makedirs(out, exist_ok=True)
    base = load_workbook(src)
    controls = roster(base)
    json.dump(controls, open(os.path.join(out, "_roster.json"), "w"), indent=1)
    for name in names:
        sc = build(name, controls)
        wb = load_workbook(src); fill(wb, sc)
        tmp = tempfile.mkdtemp(); p = os.path.join(tmp, "s.xlsx"); wb.save(p)
        res = subprocess.run([sys.executable, RECALC, p, "120"], capture_output=True, text=True)
        wv = load_workbook(p, data_only=True)
        sc["asOf"] = AS_OF
        sc["expected"] = extract(wv, sc)
        json.dump(sc, open(os.path.join(out, name + ".json"), "w"), indent=1, default=str)
        print(name, "final=%.4f cap=%s" % (sc["expected"]["final"], sc["expected"]["cap"]), flush=True)
        shutil.rmtree(tmp)

if __name__ == "__main__":
    main()
