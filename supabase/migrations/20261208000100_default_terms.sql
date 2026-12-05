-- Default invoice footer and terms & conditions.
--
-- Only fills them in where they're still empty: anything already typed in
-- Settings is left alone. Edit the wording any time in Settings → Branding.
-- Issued invoices keep the terms they were issued with. Safe to run more than once.

update public.business_settings
   set invoice_footer = 'Thanks for choosing The Auto Surgeon. We appreciate your business.'
 where coalesce(trim(invoice_footer), '') = '';

update public.business_settings
   set terms_and_conditions = concat_ws(E'\n',
     '1. Payment is due in full when the work is complete. Vehicles are released once the invoice has been paid in full.',
     '2. We''ll tell you when your vehicle is ready. Vehicles not collected within 3 days of that notice may be charged storage at £10 per day.',
     '3. We only carry out work beyond the agreed estimate with your approval.',
     '4. Please check this invoice and contact us within 7 days if anything looks wrong.',
     '5. These terms don''t affect your statutory rights.')
 where coalesce(trim(terms_and_conditions), '') = '';
