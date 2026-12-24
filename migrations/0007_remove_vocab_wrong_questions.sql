-- 修 action.ts 的 record_answer 舊版邏輯：單字測驗答錯也會被寫進 user_wrong_questions，
-- 登入同步後就以「題目已不在題庫中」出現在錯題本。單字的弱點由 user_answer_history
-- 與 user_vocab_mastery 推導（單字複習本），這裡刪掉不會遺失任何單字紀錄。
-- 題庫題目的 category_id 沒有 'vocab' 這個值，所以不會誤刪真正的錯題。

DELETE FROM user_wrong_questions WHERE category_id = 'vocab';
