import json, re, math, sys, datetime
import yaml

# ---- YAML 1.2 core schema loader, timestamps as strings ----
class CoreLoader(yaml.SafeLoader):
    yaml_implicit_resolvers = {}
    yaml_constructors = dict(yaml.SafeLoader.yaml_constructors)

def _res(tag, rx, first):
    CoreLoader.add_implicit_resolver(tag, re.compile(rx), first)

_res('tag:yaml.org,2002:null', r'^(?:~|null|Null|NULL|)$', ['~', 'n', 'N', ''])
_res('tag:yaml.org,2002:bool', r'^(?:true|True|TRUE|false|False|FALSE)$', list('tTfF'))
_res('tag:yaml.org,2002:int', r'^(?:[-+]?[0-9]+|0o[0-7]+|0x[0-9a-fA-F]+)$', list('-+0123456789'))
_res('tag:yaml.org,2002:float',
     r'^(?:[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$',
     list('-+0123456789.'))

def c_null(l, n): return None
def c_bool(l, n): return l.construct_scalar(n).lower() == 'true'
def c_int(l, n):
    s = l.construct_scalar(n)
    if s.startswith('0o'): return int(s[2:], 8)
    if s.startswith('0x'): return int(s[2:], 16)
    return int(s, 10)
def c_float(l, n):
    s = l.construct_scalar(n).lower()
    if s.endswith('.inf'): return -math.inf if s.startswith('-') else math.inf
    if s.endswith('.nan'): return math.nan
    return float(s)
CoreLoader.add_constructor('tag:yaml.org,2002:null', c_null)
CoreLoader.add_constructor('tag:yaml.org,2002:bool', c_bool)
CoreLoader.add_constructor('tag:yaml.org,2002:int', c_int)
CoreLoader.add_constructor('tag:yaml.org,2002:float', c_float)

# ---- canonical serialisation (Appendix D) ----
TOP = ['type','id','title','description','resource','tags','aliases','generated','verified','status',
       'stale_after','sources','usage_window','provenance','links','media']
RE_TS = re.compile(r'(?:[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:[0-9]{2}))', re.A)
KW = {'null','true','false','yes','no','y','n','on','off'}

def printable(c):
    o = ord(c)
    return (0x20 <= o <= 0x7E) or (0xA0 <= o <= 0xD7FF) or (0xE000 <= o <= 0xFFFD) or o >= 0x10000

def needs_escape(c):
    return c in '\\"\n\t\r' or not printable(c) or ord(c) in (0x85, 0x2028, 0x2029, 0xFEFF)

def plain_safe(s):
    if s == '' or s[0] in ' \t' or s[-1] in ' \t': return False
    c = s[0]
    if not (('A' <= c <= 'Z') or ('a' <= c <= 'z') or c in '_/'):
        if s.startswith('./') and len(s) > 2 and s[2] != '.': pass
        elif s.startswith('../') and len(s) > 3 and s[3] != '.': pass
        else: return False
    for ch in s:
        if ord(ch) < 0x20 or needs_escape(ch) or ch == '#': return False
    if ': ' in s or s.endswith(':'): return False
    if s.lower() in KW: return False
    return True

def dq(s):
    out = ['"']
    for c in s:
        if c == '\\': out.append('\\\\')
        elif c == '"': out.append('\\"')
        elif c == '\n': out.append('\\n')
        elif c == '\t': out.append('\\t')
        elif c == '\r': out.append('\\r')
        elif needs_escape(c):
            o = ord(c)
            out.append('\\u%04X' % o if o <= 0xFFFF else c)
        else: out.append(c)
    out.append('"')
    return ''.join(out)

def fmt_str(s):
    if RE_TS.fullmatch(s): return s
    if plain_safe(s): return s
    return dq(s)

def js_num(x):
    r = repr(x)
    from decimal import Decimal
    d = Decimal(r)
    sign, digs, exp = d.as_tuple()
    digs = list(digs)
    while len(digs) > 1 and digs[-1] == 0:
        digs.pop(); exp += 1
    s = ''.join(map(str, digs)); k = len(s); n = k + exp
    neg = '-' if sign else ''
    if k <= n <= 21: body = s + '0' * (n - k)
    elif 0 < n <= 21: body = s[:n] + '.' + s[n:]
    elif -6 < n <= 0: body = '0.' + '0' * (-n) + s
    else:
        e = n - 1
        m = s[0] + ('.' + s[1:] if k > 1 else '.0')
        body = m + 'e' + ('+' if e >= 0 else '-') + str(abs(e))
    return neg + body

def scalar(v):
    if v is None: return 'null'
    if v is True: return 'true'
    if v is False: return 'false'
    if isinstance(v, int): return str(v)
    if isinstance(v, float):
        if math.isnan(v): return '.nan'
        if math.isinf(v): return '.inf' if v > 0 else '-.inf'
        if v == 0: return '0'
        if v == math.floor(v): return str(int(v))
        return js_num(v)
    return fmt_str(v)

def order_keys(m, top):
    ks = [k if isinstance(k, str) else str(k) for k in m]
    if top:
        first = [k for k in TOP if k in m]
        rest = sorted([k for k in m if k not in TOP], key=lambda k: k.encode('utf-8'))
        return first + rest
    return sorted(m, key=lambda k: str(k).encode('utf-8'))

def is_empty_coll(v): return (isinstance(v, (list, dict)) and len(v) == 0)

def ser_map(m, ind, top=False):
    lines = []
    pad = ' ' * ind
    for k in order_keys(m, top):
        v = m[k]
        ks = fmt_str(k) if isinstance(k, str) else scalar(k)
        if isinstance(v, dict) and v:
            lines.append(pad + ks + ':'); lines += ser_map(v, ind + 2)
        elif isinstance(v, list) and v:
            lines.append(pad + ks + ':'); lines += ser_list(v, ind + 2)
        elif isinstance(v, dict): lines.append(pad + ks + ': {}')
        elif isinstance(v, list): lines.append(pad + ks + ': []')
        else: lines.append(pad + ks + ': ' + scalar(v))
    return lines

def ser_list(l, ind):
    lines = []
    pad = ' ' * ind
    for v in l:
        if isinstance(v, dict) and v:
            sub = ser_map(v, ind + 2)
            sub[0] = pad + '- ' + sub[0][ind + 2:]
            lines += sub
        elif isinstance(v, list) and v:
            lines.append(pad + '-'); lines += ser_list(v, ind + 2)
        elif isinstance(v, dict): lines.append(pad + '- {}')
        elif isinstance(v, list): lines.append(pad + '- []')
        else: lines.append(pad + '- ' + scalar(v))
    return lines

def canon(m):
    return '\n'.join(ser_map(m, 0, True)) + '\n'

# ---- type checks ----
LIM = 2**53 - 1
def is_empty(v): return v is None or v == '' or (isinstance(v, (list, dict)) and len(v) == 0)
def isnum(v): return isinstance(v, (int, float)) and not isinstance(v, bool)

def real_date(s):
    m = re.fullmatch(r'([0-9]{4})-([0-9]{2})-([0-9]{2})', s, re.A)
    if not m: return None
    y, mo, d = map(int, m.groups())
    if y < 1: return None
    try: datetime.date(y, mo, d)
    except ValueError: return None
    return (y, mo, d)

RE_DT = re.compile(r'([0-9]{4}-[0-9]{2}-[0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.([0-9]+))?(Z|[+-][0-9]{2}:[0-9]{2})', re.A)
def parse_dt(s):
    """returns (utc_string, native) or None"""
    m = RE_DT.fullmatch(s)
    if not m: return None
    ds, H, M, S, frac, tz = m.groups()
    d = real_date(ds)
    if not d: return None
    H, M, S = int(H), int(M), int(S)
    if H > 23 or M > 59 or S > 59: return None
    off = datetime.timedelta(0)
    if tz != 'Z':
        oh, om = int(tz[1:3]), int(tz[4:6])
        if oh > 23 or om > 59: return None
        off = datetime.timedelta(hours=oh, minutes=om) * (1 if tz[0] == '+' else -1)
    try:
        t = datetime.datetime(d[0], d[1], d[2], H, M, S) - off
    except OverflowError:
        return None
    f = (frac or '')[:6].rstrip('0')
    out = '%04d-%02d-%02dT%02d:%02d:%02d' % (t.year, t.month, t.day, t.hour, t.minute, t.second)
    if f: out += '.' + f
    out += 'Z'
    native = (tz == 'Z' and frac is None)
    return out, native

def check(ty, v, spec):
    """returns (conforms, column_value, native_bool). scalar items only."""
    if ty == 'string':
        if isinstance(v, str) and '\x00' not in v: return True, v, True
    elif ty == 'integer':
        if isinstance(v, int) and not isinstance(v, bool) and abs(v) <= LIM: return True, v, True
        if isinstance(v, float) and math.isfinite(v) and v == math.floor(v) and abs(v) <= LIM: return True, int(v), True
    elif ty == 'number':
        if isnum(v) and (not isinstance(v, float) or math.isfinite(v)):
            if isinstance(v, float) and v == math.floor(v):
                if abs(v) <= LIM: return True, int(v), True
            elif isinstance(v, int):
                if abs(v) <= LIM: return True, v, True
            else: return True, v, True
    elif ty == 'decimal':
        if isinstance(v, str) and re.fullmatch(r'-?[0-9]+(\.[0-9]+)?', v, re.A): return True, v, False
    elif ty == 'boolean':
        if isinstance(v, bool): return True, v, True
    elif ty == 'date':
        if isinstance(v, str) and real_date(v): return True, v, True
    elif ty == 'datetime':
        if isinstance(v, str):
            r = parse_dt(v)
            if r: return True, r[0], r[1]
    return False, None, False

SCALARS = {'string','integer','number','decimal','boolean','date','datetime'}
STANDARD = set(TOP)

class St:
    warn = False

def process_field(spec, v, st, allow_map=True):
    """returns (columns dict for this field, overflow value or MISSING)."""
    name = spec['name']; ty = spec['type']
    NONE = object()
    if ty == 'map':
        if is_empty(v): return {}, v
        if not isinstance(v, dict):
            st.warn = True; return {}, v
        subs = {}
        for sf in spec.get('fields', []) or []:
            if sf.get('type') in SCALARS and '.' not in sf['name']: subs.setdefault(sf['name'], sf)
        cols = {}; ov = {}
        for k, sv in v.items():
            if k in subs:
                c, o = process_field(subs[k], sv, st)
                for ck, cv in c.items(): cols[name + '.' + ck] = cv
                if o is not NONE_MARK: ov[k] = o
            else:
                ov[k] = sv
        return cols, (ov if ov else NONE_MARK)
    # scalar / list
    lst = bool(spec.get('list'))
    vals = spec.get('values')
    if is_empty(v):
        if v == '' and not lst and ty == 'string':
            return {name: ''}, NONE_MARK
        return {}, v
    def out_of_values(items):
        if ty == 'string' and vals is not None:
            return any(i not in vals for i in items)
        return False
    if lst:
        items = v if isinstance(v, list) else [v]
        res = [check(ty, i, spec) for i in items]
        if not all(r[0] for r in res):
            st.warn = True; return {}, v
        if out_of_values(items): st.warn = True
        col = [r[1] for r in res]
        native = isinstance(v, list) and all(r[2] for r in res)
        return {name: col}, (NONE_MARK if native else v)
    ok, col, native = check(ty, v, spec)
    if not ok:
        st.warn = True; return {}, v
    if out_of_values([v]): st.warn = True
    return {name: col}, (NONE_MARK if native else v)

NONE_MARK = object()

def resolve(case):
    shared = case.get('shared') or []
    fields = {}
    st = St()
    def add(fl, over):
        for f in fl:
            n = f.get('name')
            if not isinstance(n, str) or '.' in n: continue
            if n in STANDARD:
                st.warn = True; continue
            if f.get('type') not in SCALARS and f.get('type') != 'map':
                fields.pop(n, None) if over else None
                if over: fields[n] = None
                continue
            if over or n not in fields or fields[n] is None and not over:
                fields[n] = f
    add(shared, False)
    add(case.get('fields') or [], True)
    data = yaml.load(case['yaml'], Loader=CoreLoader) or {}
    cols = {}; ov = {}
    for k, v in data.items():
        spec = fields.get(k)
        if spec is None:
            ov[k] = v; continue
        c, o = process_field(spec, v, st)
        cols.update(c)
        if o is not NONE_MARK: ov[k] = o
    for n, spec in fields.items():
        if spec and spec.get('required'):
            if n not in data or is_empty(data[n]): st.warn = True
    return {'id': case['id'], 'columns': cols,
            'overflow': canon(ov) if ov else None, 'warning': st.warn}

if __name__ == '__main__':
    cases = json.load(open('cases-input.json'))
    with open('results-indep.jsonl', 'w') as f:
        for c in cases:
            f.write(json.dumps(resolve(c), ensure_ascii=False, allow_nan=False) + '\n')
