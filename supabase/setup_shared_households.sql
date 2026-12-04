-- HomeVault shared household foundation.
-- Run this once in Supabase SQL Editor for a new/prototype database.
-- If prototype public.rooms or public.items tables already exist with the old
-- columns, back them up and rename them before running this setup script.

DO $$
BEGIN
  IF to_regclass('public.households') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'households'
         AND column_name = 'join_code'
     ) THEN
    RAISE EXCEPTION 'public.households already exists with a different schema. Back it up and migrate it before running this script.';
  END IF;

  IF to_regclass('public.rooms') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'rooms'
         AND column_name = 'household_id'
     ) THEN
    RAISE EXCEPTION 'public.rooms already exists without household_id. Back it up and rename/migrate it before running this script.';
  END IF;

  IF to_regclass('public.categories') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'categories'
         AND column_name = 'household_id'
     ) THEN
    RAISE EXCEPTION 'public.categories already exists with a different schema. Back it up and migrate it before running this script.';
  END IF;

  IF to_regclass('public.items') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'items'
         AND column_name = 'category_id'
     ) THEN
    RAISE EXCEPTION 'public.items already exists without category_id. Back it up and rename/migrate it before running this script.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 120),
  join_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.household_members (
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, household_id)
);

CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, household_id)
);

CREATE TABLE IF NOT EXISTS public.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  category_id uuid NOT NULL,
  room_id uuid,
  name text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 200),
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  manufacturer text,
  model_number text,
  serial_number text,
  purchase_date date,
  purchase_price numeric(12, 2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  item_condition text,
  estimated_value numeric(12, 2) CHECK (estimated_value IS NULL OR estimated_value >= 0),
  barcode_value text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT items_category_same_household_fk
    FOREIGN KEY (category_id, household_id)
    REFERENCES public.categories (id, household_id) ON DELETE RESTRICT,
  CONSTRAINT items_room_same_household_fk
    FOREIGN KEY (room_id, household_id)
    REFERENCES public.rooms (id, household_id) ON DELETE NO ACTION
);

CREATE UNIQUE INDEX IF NOT EXISTS rooms_household_name_lower_uidx
  ON public.rooms (household_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS categories_household_name_lower_uidx
  ON public.categories (household_id, lower(name));
CREATE INDEX IF NOT EXISTS household_members_user_id_idx
  ON public.household_members (user_id);
CREATE INDEX IF NOT EXISTS rooms_household_id_idx
  ON public.rooms (household_id);
CREATE INDEX IF NOT EXISTS categories_household_id_idx
  ON public.categories (household_id);
CREATE INDEX IF NOT EXISTS items_household_id_idx
  ON public.items (household_id);
CREATE INDEX IF NOT EXISTS items_category_id_idx
  ON public.items (category_id);
CREATE INDEX IF NOT EXISTS items_room_id_idx
  ON public.items (room_id);

ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "members can read their households" ON public.households;
CREATE POLICY "members can read their households"
  ON public.households FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = households.id
        AND member.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "users can read their memberships" ON public.household_members;
CREATE POLICY "users can read their memberships"
  ON public.household_members FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "members can manage rooms" ON public.rooms;
CREATE POLICY "members can manage rooms"
  ON public.rooms FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = rooms.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = rooms.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "members can manage categories" ON public.categories;
CREATE POLICY "members can manage categories"
  ON public.categories FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = categories.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = categories.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "members can manage items" ON public.items;
CREATE POLICY "members can manage items"
  ON public.items FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = items.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.household_members AS member
      WHERE member.household_id = items.household_id
        AND member.user_id = (SELECT auth.uid())
    )
  );

REVOKE ALL ON public.households, public.household_members
  FROM anon, authenticated;
REVOKE ALL ON public.rooms, public.categories, public.items FROM anon;
GRANT SELECT ON public.households, public.household_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.rooms, public.categories, public.items TO authenticated;

CREATE OR REPLACE FUNCTION public.create_household(p_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_household_id uuid;
  v_join_code text;
  v_name text := btrim(coalesce(p_name, ''));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in to create a household.' USING ERRCODE = '28000';
  END IF;
  IF v_name = '' OR char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'Enter a household name of 1 to 120 characters.' USING ERRCODE = '22023';
  END IF;

  LOOP
    v_join_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.households WHERE join_code = v_join_code
    );
  END LOOP;

  INSERT INTO public.households (name, join_code)
  VALUES (v_name, v_join_code)
  RETURNING id INTO v_household_id;

  INSERT INTO public.household_members (household_id, user_id)
  VALUES (v_household_id, v_user_id);

  INSERT INTO public.categories (household_id, name)
  VALUES
    (v_household_id, 'Appliances'),
    (v_household_id, 'Clothing'),
    (v_household_id, 'Electronics'),
    (v_household_id, 'Furniture'),
    (v_household_id, 'Other')
  ON CONFLICT DO NOTHING;

  RETURN v_household_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_household(p_join_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_household_id uuid;
  v_join_code text := upper(btrim(coalesce(p_join_code, '')));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'You must be signed in to join a household.' USING ERRCODE = '28000';
  END IF;
  IF v_join_code = '' THEN
    RAISE EXCEPTION 'Enter a household invite code.' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_household_id
  FROM public.households
  WHERE join_code = v_join_code;

  IF v_household_id IS NULL THEN
    RAISE EXCEPTION 'That invite code was not found.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.household_members (household_id, user_id)
  VALUES (v_household_id, v_user_id)
  ON CONFLICT (household_id, user_id) DO NOTHING;

  RETURN v_household_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_household(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_household(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_household(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_household(text) TO authenticated;



