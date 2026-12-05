set timezone = 'UTC';
-- q1 Which members belong to the Harrowgate Central branch, by name then member number?
select m.member_no, m.full_name, m.joined from members m join branches b on b.code = m.branch_code where b.name = 'Harrowgate Central' order by m.full_name, m.member_no;
-- q2 Which accounts are overdrawn, and how far past the overdraft limit of their type are they, most overdrawn first?
select a.id, m.full_name, a.balance, t.overdraft_limit, a.balance + t.overdraft_limit as headroom from accounts a join members m on m.member_no = a.member_no join account_types t on t.code = a.type_code where a.balance < 0 order by a.balance, a.id;
-- q3 Which accounts have a stored balance that differs from the sum of their transactions, with the difference?
select a.id, a.balance, sum(x.amount) as txn_total, a.balance - sum(x.amount) as diff from accounts a join transactions x on x.account_id = a.id group by a.id, a.balance having a.balance <> sum(x.amount) order by a.id;
-- q4 Which accounts have transactions summing to exactly zero or exactly 1000, by account id?
select a.id, sum(x.amount) as txn_total, count(*) as n from accounts a join transactions x on x.account_id = a.id group by a.id having sum(x.amount) = 0 or sum(x.amount) = 1000 order by a.id;
-- q5 Which loans have been fully repaid by their payments, listing principal and total paid, largest principal first?
select l.id, m.full_name, l.principal, sum(p.amount) as paid from loans l join members m on m.member_no = l.member_no join loan_payments p on p.loan_id = l.id group by l.id, m.full_name, l.principal having sum(p.amount) >= l.principal order by l.principal desc, l.id;
-- q6 Which guarantors stand behind a loan to a member of a different branch than their own, by loan and guarantor?
select g.loan_id, b.full_name as borrower, gm.full_name as guarantor, g.pledged from guarantors g join loans l on l.id = g.loan_id join members b on b.member_no = l.member_no join members gm on gm.member_no = g.member_no where b.branch_code <> gm.branch_code order by g.loan_id, gm.member_no;
-- q7 Which transactions of 200 or more posted between 1 March 2024 and 30 September 2024, in time order?
select x.id, x.account_id, x.posted_at, x.amount from transactions x where x.amount >= 200 and x.posted_at >= timestamp '2024-03-01 00:00:00' and x.posted_at < timestamp '2024-10-01 00:00:00' order by x.posted_at, x.id;
-- q8 What total dividend did each branch's members receive, highest first?
select b.name, sum(d.amount) as total_dividend, count(*) as n from dividends d join members m on m.member_no = d.member_no join branches b on b.code = m.branch_code group by b.name order by total_dividend desc, b.name;
