# frozen_string_literal: false
require 'psych'
require 'json'

MAXSAFE = 2**53 - 1
MAXI64 = 2**63 - 1
STANDARD = %w[type id title description resource tags aliases generated verified status stale_after sources usage_window provenance links media superseded_by]

# ---------- YAML 1.2 core schema over the Psych AST ----------
def resolve_plain(s)
  return nil if s == '' || s =~ /\A(~|null|Null|NULL)\z/
  return true if s =~ /\A(true|True|TRUE)\z/
  return false if s =~ /\A(false|False|FALSE)\z/
  return s.to_i if s =~ /\A[-+]?[0-9]+\z/
  return s[2..-1].to_i(8) if s =~ /\A0o[0-7]+\z/
  return s[2..-1].to_i(16) if s =~ /\A0x[0-9a-fA-F]+\z/
  return (s.start_with?('-') ? -Float::INFINITY : Float::INFINITY) if s =~ /\A[-+]?\.(inf|Inf|INF)\z/
  return Float::NAN if s =~ /\A\.(nan|NaN|NAN)\z/
  if s =~ /\A[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?\z/
    return s.sub(/\.(?=[eE]|\z)/, '').to_f if s =~ /\A[-+]?[0-9]+\.([eE].*)?\z/
    return s.to_f
  end
  s
end

def convert(node)
  case node
  when Psych::Nodes::Scalar
    if node.tag == 'tag:yaml.org,2002:str' || !node.plain
      node.value.dup
    else
      v = resolve_plain(node.value)
      v.is_a?(String) ? v.dup : v
    end
  when Psych::Nodes::Mapping
    h = {}
    node.children.each_slice(2) { |k, v| key = convert(k); key = key.to_s unless key.is_a?(String); h[key] = convert(v) }
    h
  when Psych::Nodes::Sequence
    node.children.map { |c| convert(c) }
  else
    nil
  end
end

# libyaml rejects a colon inside a plain scalar in flow context; quote such scalars (always strings in the core schema)
def fix_flow(text)
  out = +""; depth = 0; q = nil; tok = +""
  flush = lambda do
    unless tok.empty?
      parts = tok.split(/(: )/, 2)
      parts.map! do |pt|
        t = pt.strip
        if t =~ /\A[^"'\[\]{},]*:[^ ][^"']*\z/ || (t.include?(":") && t !~ /\A["']/ && pt != ": ")
          pt.sub(t, "\"" + t + "\"")
        else pt end
      end
      out << parts.join
      tok.clear
    end
  end
  text.each_char do |c|
    if q
      out << c; q = nil if c == q
    elsif depth > 0 && (c == "\"" || c == "'")
      flush.call; out << c; q = c
    elsif c == "[" || c == "{"
      flush.call; out << c; depth += 1
    elsif (c == "]" || c == "}") && depth > 0
      flush.call; out << c; depth -= 1
    elsif depth > 0 && c == ","
      flush.call; out << c
    elsif depth > 0
      tok << c
    else
      out << c
    end
  end
  out
end

def parse_yaml(text)
  doc = begin
    Psych.parse(text)
  rescue Psych::SyntaxError
    Psych.parse(fix_flow(text))
  end
  return {} if doc.nil?
  v = convert(doc.root)
  v.is_a?(Hash) ? v : {}
end

# ---------- canonical writer (Appendix D) ----------
ORD_TOP = %w[type id title description resource tags aliases generated verified status stale_after sources usage_window provenance links media]
ORD_BYAT = %w[by at]
ORD_SRC = %w[id resource title author last_modified usage_count usage_window withheld]
ORD_FT = %w[from to]
ORD_PROV = %w[confidence source]
ORD_LINK = %w[rel to note by at state resolved verified]
ORD_RES = %w[by at outcome]
ORD_MEDIA = %w[uri hash type describes]
CHILD_ORD = { 'generated' => ORD_BYAT, 'verified' => ORD_BYAT, 'sources' => ORD_SRC, 'usage_window' => ORD_FT,
              'provenance' => ORD_PROV, 'links' => ORD_LINK, 'resolved' => ORD_RES, 'media' => ORD_MEDIA }

def escape_str(s)
  out = '"'
  s.each_char do |c|
    o = c.ord
    out << case c
           when '\\' then '\\\\'
           when '"' then '\\"'
           when "\n" then '\\n'
           when "\t" then '\\t'
           when "\r" then '\\r'
           else
             printable = (o >= 0x20 && o <= 0x7E) || (o >= 0xA0 && o <= 0xD7FF) || (o >= 0xE000 && o <= 0xFFFD) || o >= 0x10000
             printable = false if [0x85, 0x2028, 0x2029, 0xFEFF].include?(o)
             printable ? c : format('\\u%04X', o)
           end
  end
  out << '"'
end

DATE_RE = /\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z/
TS_RE = /\A[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})\z/

def plain_safe?(s)
  return false if s.empty?
  return false if s =~ /\A[ \t]/ || s =~ /[ \t]\z/
  f = s[0]
  ok = f =~ /[A-Za-z_\/]/ || (s.start_with?('./') && s.length > 2 && s[2] != '.') || (s.start_with?('../') && s.length > 3 && s[3] != '.')
  return false unless ok
  s.each_char do |c|
    o = c.ord
    return false if o < 0x20 || c == '\\' || c == '"' || c == '#' || o == 0x7F
    return false if (o >= 0x80 && o < 0xA0) || [0x2028, 0x2029, 0xFEFF].include?(o) || (o >= 0xD800 && o <= 0xDFFF) || o == 0xFFFE || o == 0xFFFF
  end
  return false if s.include?(': ') || s.end_with?(':')
  return false if %w[null true false yes no y n on off].include?(s.downcase)
  true
end

def js_float(x)
  return '.inf' if x == Float::INFINITY
  return '-.inf' if x == -Float::INFINITY
  return '.nan' if x.nan?
  return x.to_i.to_s if x == x.floor
  neg = x < 0
  a = x.abs
  digits = nil; e = nil
  (1..17).each do |p|
    t = format("%.#{p - 1}e", a)
    if t.to_f == a
      m, ex = t.split('e')
      digits = m.delete('.').sub(/0+\z/, '')
      digits = '0' if digits.empty?
      e = ex.to_i
      break
    end
  end
  k = digits.length
  n = e + 1
  r = if k <= n && n <= 21 then digits + '0' * (n - k)
      elsif 0 < n && n <= 21 then digits[0, n] + '.' + digits[n..-1]
      elsif -6 < n && n <= 0 then '0.' + '0' * (-n) + digits
      else
        sign = (n - 1) >= 0 ? '+' : '-'
        mant = k == 1 ? digits + '.0' : digits[0] + '.' + digits[1..-1]
        mant + 'e' + sign + (n - 1).abs.to_s
      end
  neg ? '-' + r : r
end

def scalar_text(v)
  case v
  when nil then 'null'
  when true then 'true'
  when false then 'false'
  when Integer then v.to_s
  when Float then js_float(v)
  when String
    if v =~ DATE_RE || v =~ TS_RE || plain_safe?(v) then v else escape_str(v) end
  else escape_str(v.to_s)
  end
end

def sorted_keys(h, order)
  listed = (order || []).select { |k| h.key?(k) }
  rest = h.keys.reject { |k| listed.include?(k) }.sort_by { |k| k.to_s.b }
  listed + rest
end

def emit_map(h, indent, order)
  pad = ' ' * indent
  lines = []
  sorted_keys(h, order).each do |k|
    v = h[k]
    ks = scalar_text(k)
    if v.is_a?(Hash) && !v.empty?
      lines << "#{pad}#{ks}:"
      lines.concat(emit_map(v, indent + 2, CHILD_ORD[k.to_s] && !CHILD_ORD[k.to_s].nil? && k.to_s == 'usage_window' ? ORD_FT : CHILD_ORD[k.to_s]))
    elsif v.is_a?(Array) && !v.empty?
      lines << "#{pad}#{ks}:"
      lines.concat(emit_list(v, indent + 2, CHILD_ORD[k.to_s]))
    elsif v.is_a?(Hash)
      lines << "#{pad}#{ks}: {}"
    elsif v.is_a?(Array)
      lines << "#{pad}#{ks}: []"
    else
      lines << "#{pad}#{ks}: #{scalar_text(v)}"
    end
  end
  lines
end

def emit_list(a, indent, order)
  pad = ' ' * indent
  lines = []
  a.each do |v|
    if v.is_a?(Hash) && !v.empty?
      sub = emit_map(v, indent + 2, order)
      sub[0] = pad + '- ' + sub[0][(indent + 2)..-1]
      lines.concat(sub)
    elsif v.is_a?(Array) && !v.empty?
      lines << "#{pad}-"
      lines.concat(emit_list(v, indent + 2, nil))
    elsif v.is_a?(Hash)
      lines << "#{pad}- {}"
    elsif v.is_a?(Array)
      lines << "#{pad}- []"
    else
      lines << "#{pad}- #{scalar_text(v)}"
    end
  end
  lines
end

def canonical(h)
  emit_map(h, 0, ORD_TOP).map { |l| l + "\n" }.join
end

# ---------- type checks ----------
def empty_val?(v)
  v.nil? || v == '' || v == [] || v == {}
end

def real_date?(y, m, d)
  return false if y < 1 || y > 9999 || m < 1 || m > 12 || d < 1
  leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
  dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
  d <= dim
end

def days_from_civil(y, m, d)
  y -= 1 if m <= 2
  era = (y >= 0 ? y : y - 399) / 400
  yoe = y - era * 400
  doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
  doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
  era * 146097 + doe - 719468
end

def civil_from_days(z)
  z += 719468
  era = (z >= 0 ? z : z - 146096) / 146097
  doe = z - era * 146097
  yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
  y = yoe + era * 400
  doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
  mp = (5 * doy + 2) / 153
  d = doy - (153 * mp + 2) / 5 + 1
  m = mp + (mp < 10 ? 3 : -9)
  y += 1 if m <= 2
  [y, m, d]
end

# returns nil when not conforming, else [utc_string, native?]
def parse_datetime(s)
  m = /\A([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.([0-9]+))?(Z|[+-][0-9]{2}:[0-9]{2})\z/.match(s)
  return nil unless m
  y, mo, d, h, mi, se = m[1].to_i, m[2].to_i, m[3].to_i, m[4].to_i, m[5].to_i, m[6].to_i
  return nil unless real_date?(y, mo, d) && h <= 23 && mi <= 59 && se <= 59
  off = 0
  unless m[8] == 'Z'
    oh = m[8][1, 2].to_i; om = m[8][4, 2].to_i
    return nil if oh > 23 || om > 59
    off = (oh * 3600 + om * 60) * (m[8][0] == '-' ? -1 : 1)
  end
  native = (m[7].nil? && m[8] == 'Z')
  total = days_from_civil(y, mo, d) * 86400 + h * 3600 + mi * 60 + se - off
  days, rem = total.divmod(86400)
  yy, mm, dd = civil_from_days(days)
  out = format('%04d-%02d-%02dT%02d:%02d:%02d', yy, mm, dd, rem / 3600, (rem % 3600) / 60, rem % 60)
  if m[7]
    fr = m[7][0, 6].sub(/0+\z/, '')
    out << '.' << fr unless fr.empty?
  end
  out << 'Z'
  [out, native]
end

DEC_RE = /\A(-?)([0-9]+)(?:\.([0-9]+))?\z/

# Result: nil if not conforming; else [column_value, both?]
def check_item(type, v)
  case type
  when 'string'
    v.is_a?(String) && !v.include?("\u0000") ? [v, false] : nil
  when 'integer'
    if v.is_a?(Integer) then v.abs <= MAXSAFE ? [v, false] : nil
    elsif v.is_a?(Float) && v.finite? && v == v.floor && v.abs <= MAXSAFE then [v.to_i, false]
    end
  when 'number'
    if v.is_a?(Integer) then v.abs <= MAXSAFE ? [v, false] : nil
    elsif v.is_a?(Float)
      return nil unless v.finite?
      if v == v.floor then v.abs <= MAXSAFE ? [v.to_i, false] : nil else [v, false] end
    end
  when 'decimal'
    v.is_a?(String) && v =~ DEC_RE ? [v, true] : nil
  when 'boolean'
    v == true || v == false ? [v, false] : nil
  when 'date'
    return nil unless v.is_a?(String) && v =~ DATE_RE
    real_date?(v[0, 4].to_i, v[5, 2].to_i, v[8, 2].to_i) ? [v, false] : nil
  when 'datetime'
    return nil unless v.is_a?(String)
    r = parse_datetime(v)
    r ? [r[0], !r[1]] : nil
  end
end

KNOWN = %w[string integer number decimal boolean date datetime map]

def valid_scale(fd)
  return nil unless fd['type'] == 'decimal'
  s = fd['scale']
  s = s.to_i if s.is_a?(Float) && s.finite? && s == s.floor
  s.is_a?(Integer) && s >= 0 && s <= 18 ? s : nil
end

def units_for(str, scale)
  m = DEC_RE.match(str)
  frac = m[3] || ''
  return nil if frac.length > scale
  n = (m[2] + frac + '0' * (scale - frac.length)).to_i
  n = -n if m[1] == '-'
  n.abs <= MAXI64 ? n.to_s : nil
end

class Ctx
  attr_accessor :cols, :units, :warn
  def initialize; @cols = {}; @units = {}; @warn = false; end
end

def handle(fd, val, prefix, ctx, ovf)
  name = fd['name']
  col = prefix + name
  type = fd['type']
  if empty_val?(val)
    if val == '' && type == 'string' && !fd['list']
      ctx.cols[col] = ''
    else
      ovf[name] = val
    end
    return
  end
  if type == 'map'
    unless val.is_a?(Hash)
      ovf[name] = val; ctx.warn = true; return
    end
    subs = (fd['fields'].is_a?(Array) ? fd['fields'] : []).select { |s| s.is_a?(Hash) && s['name'].is_a?(String) && !s['name'].include?('.') && KNOWN.include?(s['type']) && s['type'] != 'map' }
    byname = {}
    subs.each { |s| byname[s['name']] = s }
    subovf = {}
    val.each do |k, v|
      if byname.key?(k) then handle(byname[k], v, col + '.', ctx, subovf)
      else subovf[k] = v end
    end
    byname.each_value { |s| ctx.warn = true if s['required'] == true && (!val.key?(s['name']) || empty_val?(val[s['name']])) }
    ovf[name] = subovf unless subovf.empty?
    return
  end
  list = fd['list'] == true
  bare = list && !val.is_a?(Array)
  items = list ? (bare ? [val] : val) : [val]
  res = items.map { |i| check_item(type, i) }
  if res.any?(&:nil?)
    ovf[name] = val; ctx.warn = true; return
  end
  both = bare || res.any? { |r| r[1] }
  colvals = res.map { |r| r[0] }
  ctx.cols[col] = list ? colvals : colvals[0]
  ovf[name] = val if both
  if type == 'string' && fd['values'].is_a?(Array)
    items.each { |i| ctx.warn = true unless fd['values'].include?(i) }
  end
  if type == 'decimal'
    sc = valid_scale(fd)
    if sc
      us = items.map do |i|
        m = DEC_RE.match(i)
        ctx.warn = true if (m[3] || '').length > sc
        units_for(i, sc)
      end
      ctx.units[col] = (list ? us : us[0]) if us.none?(&:nil?)
    end
  end
end

def run_case(c)
  decl = {}
  declwarn = false
  ((c['shared'] || []) + [:sep] + (c['fields'] || [])).each do |fd|
    next if fd == :sep
    next unless fd.is_a?(Hash) && fd['name'].is_a?(String) && !fd['name'].include?('.')
    if STANDARD.include?(fd['name']) then declwarn = true; next end
    next unless KNOWN.include?(fd['type'])
    decl[fd['name']] = fd
  end
  data = parse_yaml(c['yaml'])
  ctx = Ctx.new
  ctx.warn = declwarn
  ovf = {}
  data.each do |k, v|
    if decl.key?(k) then handle(decl[k], v, '', ctx, ovf)
    else ovf[k] = v end
  end
  decl.each_value { |fd| ctx.warn = true if fd['required'] == true && (!data.key?(fd['name']) || empty_val?(data[fd['name']])) }
  { 'id' => c['id'], 'columns' => ctx.cols, 'overflow' => ovf.empty? ? nil : canonical(ovf), 'units' => ctx.units, 'warning' => ctx.warn }
end

cases = JSON.parse(File.read(ARGV[0] || 'cases-input.json'))
cases.each { |c| puts JSON.generate(run_case(c)) }
