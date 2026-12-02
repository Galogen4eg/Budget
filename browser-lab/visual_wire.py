"""DEV-07 public SYNTHETIC-only screenshot framing; never use for private data."""
import base64
import hashlib
import json

MAX_ENCODED=320000
PART_SIZE=40000

def png_payload(result):
    data=result.get("data")
    if result.get("status")!="OK" or not isinstance(data,dict):
        return None
    encoded=data.get("png_base64")
    if type(encoded) is not str or len(encoded)>MAX_ENCODED:
        return None
    try:
        raw=base64.b64decode(encoded,validate=True)
    except ValueError:
        return None
    if not raw.startswith(b"\x89PNG\r\n\x1a\n") or hashlib.sha256(raw).hexdigest()!=data.get("sha256"):
        return None
    return encoded

def wire_parts(response,limit=60000):
    if len(json.dumps(response,ensure_ascii=True))<=limit:
        return [response]
    result=response["result"]
    encoded=png_payload(result)
    if encoded is None:
        raise ValueError("EVIDENCE_LIMIT")
    data=result["data"]
    chunks=[encoded[i:i+PART_SIZE] for i in range(0,len(encoded),PART_SIZE)]
    identity={k:response[k] for k in ("protocol","run","boot","id")}
    parts=[{**identity,"kind":"PNG_CHUNK","index":i,"count":len(chunks),
             "sha256":data["sha256"],"base64":part} for i,part in enumerate(chunks)]
    metadata={k:v for k,v in data.items() if k!="png_base64"}
    metadata["image_parts"]=len(chunks)
    parts.append({**response,"result":{**result,"data":metadata}})
    if any(len(json.dumps(p,ensure_ascii=True))>limit for p in parts):
        raise ValueError("EVIDENCE_LIMIT")
    return parts
