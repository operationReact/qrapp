"""Collect only Bro & Bro tagged AWS charges, without account-wide billing exposure in the application."""
import datetime as dt
import decimal
import json
import subprocess

def aws(*args):
    return json.loads(subprocess.check_output(["aws", *args, "--output", "json"], text=True))

def period(start, end):
    filt={"Or":[{"Tags":{"Key":"Project","Values":["broandbro"]}},{"Tags":{"Key":"Application","Values":["broandbro","Bro & Bro","BroAndBro"]}}]}
    data=aws("ce","get-cost-and-usage","--region","us-east-1","--time-period",f"Start={start},End={end}","--granularity","MONTHLY","--metrics","UnblendedCost","--filter",json.dumps(filt),"--group-by","Type=DIMENSION,Key=SERVICE")
    services={}
    for day in data.get("ResultsByTime",[]):
        for group in day.get("Groups",[]):
            amount=group["Metrics"]["UnblendedCost"]
            if amount["Unit"]!="USD": raise RuntimeError("Unexpected currency")
            name=group["Keys"][0]
            services[name]=services.get(name,decimal.Decimal(0))+decimal.Decimal(amount["Amount"])
    result={"from":str(start),"endExclusive":str(end),"estimated":any(d.get("Estimated",True) for d in data.get("ResultsByTime",[]))}
    if not services:
        return {**result,"status":"PENDING","reason":"No tagged billing groups returned; allocation may still be propagating."}
    return {**result,"status":"AVAILABLE","totalUsd":str(sum(services.values())),"services":{k:str(v) for k,v in services.items()}}

if __name__=="__main__":
    now=dt.datetime.now(dt.timezone.utc)
    start=now.date().replace(day=1)
    previous=(start-dt.timedelta(days=1)).replace(day=1)
    snapshot={"application":"broandbro","collectedAt":now.isoformat(),"source":"AWS Cost Explorer / UnblendedCost / tagged only","current":period(start,now.date()+dt.timedelta(days=1)),"previous":period(previous,start)}
    value=json.dumps(snapshot,separators=(",",":"))
    if len(value.encode())>4096: raise RuntimeError("Snapshot exceeds standard parameter limit")
    aws("ssm","put-parameter","--region","ap-south-1","--name","/broandbro/backend/prod/cost-snapshot","--type","String","--tier","Standard","--value",value,"--overwrite")
    print("Published Bro & Bro-only AWS billing snapshot")
