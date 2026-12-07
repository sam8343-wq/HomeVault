-- HomeVault barcode metadata and private receipt attachments.
-- Run after setup_shared_households.sql. This migration does not modify live data.

ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS barcode_value text,
  ADD COLUMN IF NOT EXISTS barcode_format text,
  ADD COLUMN IF NOT EXISTS photo_path text;

CREATE INDEX IF NOT EXISTS items_household_barcode_value_idx
  ON public.items (household_id, barcode_value)
  WHERE barcode_value IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS items_id_household_id_uidx
  ON public.items (id, household_id);

CREATE TABLE IF NOT EXISTS public.item_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL,
  household_id uuid NOT NULL,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (btrim(file_name) <> '' AND char_length(file_name) <= 255),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/jpeg')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT item_attachments_item_household_fk
    FOREIGN KEY (item_id, household_id)
    REFERENCES public.items (id, household_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS item_attachments_household_item_created_idx
  ON public.item_attachments (household_id, item_id, created_at DESC);

ALTER TABLE public.item_attachments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.item_attachments FROM anon;
GRANT SELECT, INSERT, DELETE ON public.item_attachments TO authenticated;

DROP POLICY IF EXISTS "members can read item attachments" ON public.item_attachments;
CREATE POLICY "members can read item attachments"
  ON public.item_attachments FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = item_attachments.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "members can add item attachments" ON public.item_attachments;
CREATE POLICY "members can add item attachments"
  ON public.item_attachments FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = item_attachments.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "members can delete item attachments" ON public.item_attachments;
CREATE POLICY "members can delete item attachments"
  ON public.item_attachments FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = item_attachments.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  );

-- Keep documents private. Files are stored as household-id/item-id/filename.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'item-attachments',
  'item-attachments',
  false,
  26214400,
  ARRAY['application/pdf', 'image/jpeg']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "household members can read item attachment files" ON storage.objects;
CREATE POLICY "household members can read item attachment files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'item-attachments'
    AND EXISTS (
      SELECT 1
      FROM public.items AS item
      JOIN public.household_members AS member
        ON member.household_id = item.household_id
      WHERE item.id::text = (storage.foldername(name))[2]
        AND item.household_id::text = (storage.foldername(name))[1]
        AND member.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "household members can upload item attachment files" ON storage.objects;
CREATE POLICY "household members can upload item attachment files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'item-attachments'
    AND EXISTS (
      SELECT 1
      FROM public.items AS item
      JOIN public.household_members AS member
        ON member.household_id = item.household_id
      WHERE item.id::text = (storage.foldername(name))[2]
        AND item.household_id::text = (storage.foldername(name))[1]
        AND member.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "household members can delete item attachment files" ON storage.objects;
CREATE POLICY "household members can delete item attachment files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'item-attachments'
    AND EXISTS (
      SELECT 1
      FROM public.items AS item
      JOIN public.household_members AS member
        ON member.household_id = item.household_id
      WHERE item.id::text = (storage.foldername(name))[2]
        AND item.household_id::text = (storage.foldername(name))[1]
        AND member.user_id = (SELECT auth.uid())
    )
  );
