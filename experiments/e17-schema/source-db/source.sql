-- E17 H8: a database that was never AI-XF. Fictional museum. Awkward on purpose: see the comments.
set timezone = 'UTC';
create type condition as enum ('good', 'fair', 'poor');

create table staff (
  id integer primary key,
  full_name text not null,
  email text unique,
  manager_id integer references staff            -- self-reference
);
create table gallery (
  id smallint primary key,
  name varchar(80) not null,
  floor smallint not null,                       -- negative floors
  opened date
);
create table artist (
  id uuid primary key,                           -- coarser type, and a key
  name text not null,                            -- two artists share a name
  born integer,
  mentor_id uuid references artist
);
create table artwork (
  accession text primary key,                    -- keys with / . and upper case; two differ only by case
  title text not null,
  artist_id uuid references artist,              -- nullable
  gallery_id smallint references gallery,
  value_gbp numeric(12,2),                       -- exact money, trailing zeros
  weight_kg double precision,
  on_display boolean not null,
  tags text[] not null default '{}',
  state condition not null,
  catalogue jsonb,
  barcode bigint,                                -- beyond 2^53
  scanned_at timestamptz,                        -- microseconds
  thumb bytea
);
comment on column artwork.value_gbp is 'Insured value in pounds.';
create table exhibition (
  id bigint primary key,                         -- bigint that does fit
  name text not null,
  opens date not null,
  closes date,
  doors time,
  created timestamp not null                     -- no time zone
);
create table exhibition_artwork (                -- join table with its own columns
  exhibition_id bigint references exhibition,
  accession text references artwork,
  position integer not null,
  label text,
  primary key (exhibition_id, accession)
);
create table condition_report (                  -- composite key, one part a foreign key
  accession text references artwork,
  seq integer,
  inspector_id integer not null references staff,
  severity smallint not null,
  notes text not null,
  primary key (accession, seq)
);
create table loan (                              -- two foreign keys to the same table
  id integer primary key,
  accession text not null references artwork,
  from_gallery smallint not null references gallery,
  to_gallery smallint references gallery,
  fee numeric not null,
  due date
);
create table import_log (line text);             -- no primary key: reported, not exported

insert into staff values
 (1, 'Ada Quill', 'ada@museum.example', null), (2, 'Ben Okoro', 'ben@museum.example', 1),
 (3, 'Chloé Dubois', null, 1), (4, 'Dai Rees', '', 2);              -- null and '' differ
insert into gallery values
 (1, 'North Hall', 0, '1987-05-01'), (2, 'Vault', -1, null), (3, 'yes', 2, '2001-02-03');  -- a name YAML could misread
insert into artist values
 ('00000000-0000-4000-8000-000000000001', 'J. Marsh', 1901, null),
 ('00000000-0000-4000-8000-000000000002', 'J. Marsh', 1932, '00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000003', '李 Wei', null, '00000000-0000-4000-8000-000000000002');
insert into artwork values
 ('1987.12/a', 'Harbour', '00000000-0000-4000-8000-000000000001', 1, 1250.50, 12.5, true, '{oil,sea}', 'good', '{"frame": {"w": 1.50}, "n": null}', 9007199254740993, '2026-03-01 09:30:00.123456+00', '\x00ff10'),
 ('1987.12/A', 'Harbour (study)', '00000000-0000-4000-8000-000000000001', 1, 300.00, 0.1, false, '{oil}', 'fair', null, 42, '2026-03-01 10:00:00+01', null),
 ('2001.7', '007', '00000000-0000-4000-8000-000000000002', 2, 0.10, 'NaN', true, '{"two words","a,b"}', 'poor', '[]', null, null, ''),
 ('2010-3', E'Line one\n---\nid: not-an-id', '00000000-0000-4000-8000-000000000003', 3, 99999999.99, 1e-7, true, '{null-ish}', 'good', null, 7, null, null),  -- text that looks like frontmatter
 ('2015.1', '  Untitled: #4  ', null, null, null, null, false, '{oil}', 'fair', '{}', null, null, null);
insert into exhibition values
 (1, 'Tides', '2026-04-01', '2026-09-30', '09:30', '2026-01-05 08:00:00'),
 (2, 'New Work', '2026-11-01', 'infinity', null, '2026-06-01 12:00:00.5');
insert into exhibition_artwork values
 (1, '1987.12/a', 1, 'Start here'), (1, '1987.12/A', 2, null), (1, '2001.7', 3, ''), (2, '2010-3', 1, 'New'), (2, '1987.12/a', 2, 'Returning');
insert into condition_report values
 ('1987.12/a', 1, 2, 1, 'Sound.'), ('1987.12/a', 2, 3, 4, E'Flaking paint.\n\n- top left\n- edge'), ('2001.7', 1, 3, 5, 'Torn "corner": see photo'), ('2015.1', 1, 4, 2, '');
insert into loan values
 (1, '1987.12/a', 1, 2, 100, '2026-12-01'), (2, '2001.7', 2, 1, 100.0, null), (3, '2010-3', 2, null, 250.75, '2027-01-15');
insert into import_log values ('started'), ('finished');
