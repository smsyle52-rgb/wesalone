#!/usr/bin/env python3
"""Wesal: alert Saban's order manager on WhatsApp (via the QR bridge, from the
restaurant's own number) when the AI agent hands a confirmed order to a human."""
import json, subprocess, time, os, datetime
W = '11829265263179198'
TO = '967730637000'
STATE = '/opt/wesal/notifier/saban_state.json'
SEP = '\x1f'

def log(*a):
    print(datetime.datetime.utcnow().strftime('%F %T'), *a, flush=True)

def psql(sql):
    r = subprocess.run(['docker', 'compose', 'exec', '-T', 'postgres', 'psql', '-U', 'wesal', '-d', 'wesal',
                        '-At', '-F', SEP, '-R', '\x1e', '-c', sql], cwd='/opt/wesal', capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-300:])
    return [row.split(SEP) for row in r.stdout.strip('\n\x1e').split('\x1e') if row.strip()]

JS = ("fetch('http://localhost:'+(process.env.PORT||8090)+'/send',{method:'POST',headers:{'content-type':'application/json',"
      "'x-bridge-token':process.env.BRIDGE_TOKEN},body:process.argv[1]}).then(async r=>console.log(r.status,(await r.text()).slice(0,200)))"
      ".catch(e=>console.log(0,String(e)))")

def send(text):
    body = json.dumps({'workspaceId': W, 'to': TO, 'text': text}, ensure_ascii=False)
    r = subprocess.run(['docker', 'exec', 'wesal-wa-bridge', 'node', '-e', JS, body], capture_output=True, text=True, timeout=240)
    out = (r.stdout or r.stderr).strip()
    return out.startswith('200'), out

def load():
    try:
        return json.load(open(STATE))
    except Exception:
        return {'since': datetime.datetime.utcnow().isoformat() + 'Z', 'done': {}}

def save(st):
    tmp = STATE + '.tmp'
    json.dump(st, open(tmp, 'w'), ensure_ascii=False)
    os.replace(tmp, STATE)

def summary(conv):
    rows = psql(f"""select coalesce(text,'') from "Message" where "conversationId"={conv} and "messageType"='outgoing'
        and "createdAt" > now() - interval '3 hours' and coalesce(text,'') <> '' order by "createdAt" desc limit 8""")
    texts = [r[0] for r in rows]
    for t in texts:
        if any(k in t for k in ('الإجمالي', 'الاجمالي', 'المجموع', 'ملخص')):
            return t
    return texts[1] if len(texts) > 1 else (texts[0] if texts else '')

def tick(st):
    rows = psql(f"""select c.id, to_char(c."awaitingHumanReplySince" at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        coalesce(ci."sourceId",''), coalesce(nullif(trim(concat_ws(' ',ct."firstName",ct."lastName")),''),'')
        from "Conversation" c join "Contact" ct on ct.id=c."contactId"
        left join lateral (select "sourceId" from "ContactInbox" where "contactId"=c."contactId" order by "createdAt" limit 1) ci on true
        where c."workspaceId"={W} and c."awaitingHumanReplySince" > '{st['since']}'::timestamptz""")
    for conv, at, phone, name in rows:
        key = f'{conv}@{at}'
        if key in st['done']:
            continue
        last = st.setdefault('conv_last', {}).get(conv, 0)
        if time.time() - last < 3 * 3600:
            st['done'][key] = int(time.time()); save(st); continue
        confirmed = psql(f"""select 1 from "Message" where "conversationId"={conv} and "messageType"='outgoing'
            and "senderType"='bot' and "createdAt" > now() - interval '15 minutes' and text like '%تم تأكيد طلبك%' limit 1""")
        if not confirmed:
            st['done'][key] = int(time.time()); save(st)
            log('skip (no confirmed order)', conv, at)
            continue
        text = ('🔔 طلب جديد مؤكد\n'
                f'العميل: {name or "-"}\nرقمه: {phone or "-"}\n\n'
                f'{summary(conv)[:1500]}\n\nافتح المحادثة في وصال ون لإكمال الطلب.')
        ok, out = send(text)
        log('alert', conv, at, 'ok' if ok else 'FAIL', out)
        if ok:
            st['done'][key] = int(time.time())
            st.setdefault('conv_last', {})[conv] = int(time.time())
            save(st)
    # forget keys older than 3 days
    cut = time.time() - 3 * 86400
    st['done'] = {k: v for k, v in st['done'].items() if v > cut}
    st['conv_last'] = {k: v for k, v in st.get('conv_last', {}).items() if v > cut}

def main():
    st = load(); save(st)
    log('start since', st['since'])
    while True:
        try:
            tick(st)
        except Exception as e:
            log('error', str(e)[:300])
        time.sleep(20)

if __name__ == '__main__':
    main()
