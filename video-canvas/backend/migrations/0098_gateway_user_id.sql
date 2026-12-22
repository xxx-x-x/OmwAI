ALTER TABLE users ADD COLUMN gateway_user_id bigint;
CREATE UNIQUE INDEX idx_users_gateway_user_id ON users (gateway_user_id);
