-- E17 H8: eight questions, asked of the source in SQL. The target must give the same rows.
set timezone = 'UTC';
-- q1 Artworks insured for more than 1,000 pounds
select accession from artwork where value_gbp > 1000 order by accession collate "C";
-- q2 Total insured value of works on display, exactly
select sum(value_gbp)::text from artwork where on_display;
-- q3 What is in the exhibition called Tides, in order, with labels
select a.accession, x.position, x.label from exhibition_artwork x join exhibition e on e.id = x.exhibition_id join artwork a using (accession) where e.name = 'Tides' order by x.position;
-- q4 Everyone who reports to Ada Quill, at any depth
with recursive r as (select id, full_name from staff where full_name = 'Ada Quill' union select s.id, s.full_name from staff s join r on s.manager_id = r.id) select full_name from r where full_name <> 'Ada Quill' order by full_name collate "C";
-- q5 Works by artists taught, directly or not, by the J. Marsh born in 1901
with recursive r as (select id from artist where name = 'J. Marsh' and born = 1901 union select a.id from artist a join r on a.mentor_id = r.id) select accession from artwork where artist_id in (select id from r) and artist_id <> (select id from artist where name = 'J. Marsh' and born = 1901) order by accession collate "C";
-- q6 Works with a condition report of severity 4 or more, and who inspected them
select c.accession, s.full_name from condition_report c join staff s on s.id = c.inspector_id where severity >= 4 order by c.accession collate "C", c.seq;
-- q7 Loans leaving the gallery where the work now hangs
select l.id from loan l join artwork a using (accession) where l.from_gallery = a.gallery_id order by l.id;
-- q8 Works tagged oil and scanned before 2026-03-01T09:30:00Z
select accession from artwork where 'oil' = any(tags) and scanned_at < '2026-03-01T09:30:00Z' order by accession collate "C";
