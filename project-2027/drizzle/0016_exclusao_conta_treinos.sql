-- Exclusão de conta: apaga antes os treinos e as fichas da pessoa. Assim os exercícios criados por ela
-- (com o nome da ficha da academia) saem em cascata sem esbarrar na proteção do histórico
-- (workout_sets/workout_plan_exercises -> exercises é RESTRICT). Vale para qualquer exclusão de conta:
-- pela própria pessoa, pelo painel, pela limpeza automática ou pela recusa do responsável.
CREATE OR REPLACE FUNCTION p27_delete_user_training() RETURNS trigger AS $$
BEGIN
  DELETE FROM workout_sessions WHERE user_id = OLD.id;
  DELETE FROM workout_plans WHERE user_id = OLD.id;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS users_delete_training ON users;--> statement-breakpoint
CREATE TRIGGER users_delete_training BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION p27_delete_user_training();
