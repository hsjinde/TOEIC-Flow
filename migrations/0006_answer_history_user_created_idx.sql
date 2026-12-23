-- 公開進度端點（functions/api/public/progress.ts）依 user_id + created_at 範圍彙總作答數；
-- 之前這張表只有 PK(id)，那個查詢會整表掃描。data.ts 的 ORDER BY created_at DESC LIMIT 500 也吃得到。
-- IF NOT EXISTS：重跑是 no-op。

CREATE INDEX IF NOT EXISTS idx_answer_history_user_created
  ON user_answer_history (user_id, created_at);
