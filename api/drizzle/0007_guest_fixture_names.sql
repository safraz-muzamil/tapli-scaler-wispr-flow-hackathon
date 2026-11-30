UPDATE leads AS record SET name = sample.display_name
FROM (VALUES ('Demo Customer 1','Anita Deshmukh','911000000002'),
('Demo Customer 2','Vikram Rao','911000000003'),
('Demo Customer 3','Sunita Kulkarni','911000000004'),
('Demo Customer 4','Mohan Das','911000000005'),
('Demo Customer 5','Farhan Sheikh','911000000006'),
('Demo Customer 6','Priya Nair','911000000007'),
('Demo Customer 7','Lakshmi Iyer','911000000008'),
('Demo Customer 8','Rohit Malhotra','911000000009'),
('Demo Customer 9','Deepak Tiwari','911000000010'),
('Demo Customer 10','Kavita Menon','911000000011'),
('Demo Customer 11','Rajesh Khanna','911000000012'),
('Demo Customer 12','Meera Joshi','911000000013'),
('Demo Customer 13','Sanjay Verma','911000000014'),
('Demo Customer 14','Pooja Reddy','911000000015'),
('Demo Customer 15','Arvind Nambiar','911000000016'),
('Demo Customer 16','Gopal Krishnan','911000000017'),
('Demo Customer 17','Divya Shah','911000000018')) AS sample(old_name, display_name, phone), vendors
WHERE record.vendor_id = vendors.id AND vendors.email LIKE 'guest-%@demo.invalid'
  AND record.name = sample.old_name AND record.phone = sample.phone;
--> statement-breakpoint
UPDATE clients AS record SET name = sample.display_name
FROM (VALUES ('Demo Customer 1','Anita Deshmukh','911000000002'),
('Demo Customer 2','Vikram Rao','911000000003'),
('Demo Customer 3','Sunita Kulkarni','911000000004'),
('Demo Customer 4','Mohan Das','911000000005'),
('Demo Customer 5','Farhan Sheikh','911000000006'),
('Demo Customer 6','Priya Nair','911000000007'),
('Demo Customer 7','Lakshmi Iyer','911000000008'),
('Demo Customer 8','Rohit Malhotra','911000000009'),
('Demo Customer 9','Deepak Tiwari','911000000010'),
('Demo Customer 10','Kavita Menon','911000000011'),
('Demo Customer 11','Rajesh Khanna','911000000012'),
('Demo Customer 12','Meera Joshi','911000000013'),
('Demo Customer 13','Sanjay Verma','911000000014'),
('Demo Customer 14','Pooja Reddy','911000000015'),
('Demo Customer 15','Arvind Nambiar','911000000016'),
('Demo Customer 16','Gopal Krishnan','911000000017'),
('Demo Customer 17','Divya Shah','911000000018')) AS sample(old_name, display_name, phone), vendors
WHERE record.vendor_id = vendors.id AND vendors.email LIKE 'guest-%@demo.invalid'
  AND record.name = sample.old_name AND record.phone = sample.phone;
--> statement-breakpoint
UPDATE orders AS record SET client_name = sample.display_name
FROM (VALUES ('Demo Customer 1','Anita Deshmukh','911000000002'),
('Demo Customer 2','Vikram Rao','911000000003'),
('Demo Customer 3','Sunita Kulkarni','911000000004'),
('Demo Customer 4','Mohan Das','911000000005'),
('Demo Customer 5','Farhan Sheikh','911000000006'),
('Demo Customer 6','Priya Nair','911000000007'),
('Demo Customer 7','Lakshmi Iyer','911000000008'),
('Demo Customer 8','Rohit Malhotra','911000000009'),
('Demo Customer 9','Deepak Tiwari','911000000010'),
('Demo Customer 10','Kavita Menon','911000000011'),
('Demo Customer 11','Rajesh Khanna','911000000012'),
('Demo Customer 12','Meera Joshi','911000000013'),
('Demo Customer 13','Sanjay Verma','911000000014'),
('Demo Customer 14','Pooja Reddy','911000000015'),
('Demo Customer 15','Arvind Nambiar','911000000016'),
('Demo Customer 16','Gopal Krishnan','911000000017'),
('Demo Customer 17','Divya Shah','911000000018')) AS sample(old_name, display_name, phone), vendors
WHERE record.vendor_id = vendors.id AND vendors.email LIKE 'guest-%@demo.invalid'
  AND record.client_name = sample.old_name AND record.client_phone = sample.phone;
