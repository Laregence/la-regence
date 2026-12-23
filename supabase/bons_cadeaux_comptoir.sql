-- ============================================================
-- Bons cadeaux vendus au comptoir (en plus des ventes en ligne)
-- À exécuter UNE FOIS dans Supabase > SQL Editor,
-- APRÈS supabase/bons_cadeaux.sql et supabase/bons_cadeaux_solde.sql
-- ============================================================

-- Origine de la vente : en ligne (Stripe) ou au comptoir
alter table public.bons_cadeaux
  add column if not exists origine text not null default 'en_ligne';
alter table public.bons_cadeaux
  drop constraint if exists bons_cadeaux_origine_check,
  add constraint bons_cadeaux_origine_check check (origine in ('en_ligne', 'comptoir'));

-- Moyen de paiement au comptoir (CB, espèces, chèque…)
alter table public.bons_cadeaux add column if not exists mode_paiement text;
