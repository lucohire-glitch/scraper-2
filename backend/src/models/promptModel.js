import { pool } from '../config/db.js';
import { DEFAULT_PROMPTS } from '../scripts/seedPrompts.js';

export const PromptModel = {
  async initTableAndSeed() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS prompts (
        id SERIAL PRIMARY KEY,
        feature_name TEXT NOT NULL,
        prompt_text TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (feature_name, version)
      );
      CREATE INDEX IF NOT EXISTS idx_prompts_feature ON prompts(feature_name);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_prompts_one_active ON prompts(feature_name) WHERE is_active = true;
    `);

    for (const item of DEFAULT_PROMPTS) {
      const { rows } = await pool.query(
        'SELECT COUNT(*) AS count FROM prompts WHERE feature_name = $1',
        [item.feature_name]
      );
      if (parseInt(rows[0].count, 10) === 0) {
        await pool.query(
          `INSERT INTO prompts (feature_name, prompt_text, version, is_active, created_at, updated_at)
           VALUES ($1, $2, 1, true, now(), now())`,
          [item.feature_name, item.prompt_text]
        );
      }
    }
  },

  async getActivePrompt(featureName) {
    const { rows } = await pool.query(
      `SELECT id, feature_name, prompt_text, version, is_active, created_at, updated_at
       FROM prompts
       WHERE feature_name = $1 AND is_active = true
       ORDER BY version DESC
       LIMIT 1`,
      [featureName]
    );
    return rows[0] || null;
  },

  renderPrompt(template, vars = {}) {
    let out = String(template || '');
    for (const [key, val] of Object.entries(vars || {})) {
      out = out.split(`{{${key}}}`).join(String(val ?? ''));
    }
    return out;
  },

  async listFeaturesSummary() {
    const { rows } = await pool.query(
      `SELECT id, feature_name, prompt_text, version, is_active, created_at, updated_at
       FROM prompts
       ORDER BY feature_name ASC, version DESC`
    );

    const byFeature = new Map();
    for (const row of rows) {
      if (!byFeature.has(row.feature_name)) {
        byFeature.set(row.feature_name, []);
      }
      byFeature.get(row.feature_name).push(row);
    }

    const summaries = [];
    for (const [featureName, versions] of byFeature.entries()) {
      const activeRow = versions.find((v) => v.is_active) || null;
      const displayRow = activeRow || versions[0];
      summaries.push({
        id: displayRow.id,
        feature_name: featureName,
        prompt_text: displayRow.prompt_text,
        version: displayRow.version,
        is_active: displayRow.is_active,
        created_at: displayRow.created_at,
        updated_at: displayRow.updated_at,
        total_versions: versions.length,
        active_version: activeRow ? activeRow.version : null,
      });
    }
    return summaries;
  },

  async getHistoryByFeature(featureName) {
    const { rows } = await pool.query(
      `SELECT id, feature_name, prompt_text, version, is_active, created_at, updated_at
       FROM prompts
       WHERE feature_name = $1
       ORDER BY version DESC`,
      [featureName]
    );
    return rows;
  },

  async saveNewVersion(featureName, promptText, isActive = true) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const maxRes = await client.query(
        'SELECT COALESCE(MAX(version), 0) AS max_ver FROM prompts WHERE feature_name = $1',
        [featureName]
      );
      const nextVersion = parseInt(maxRes.rows[0].max_ver, 10) + 1;

      if (isActive) {
        await client.query(
          `UPDATE prompts
           SET is_active = false, updated_at = now()
           WHERE feature_name = $1 AND is_active = true`,
          [featureName]
        );
      }

      const insertRes = await client.query(
        `INSERT INTO prompts (feature_name, prompt_text, version, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, now(), now())
         RETURNING id, feature_name, prompt_text, version, is_active, created_at, updated_at`,
        [featureName, promptText, nextVersion, Boolean(isActive)]
      );

      await client.query('COMMIT');
      return insertRes.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async setVersionStatus(id, isActive) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existingRes = await client.query(
        `SELECT id, feature_name, prompt_text, version, is_active, created_at, updated_at
         FROM prompts
         WHERE id = $1`,
        [id]
      );
      const target = existingRes.rows[0];
      if (!target) {
        await client.query('ROLLBACK');
        return null;
      }

      if (isActive === true) {
        await client.query(
          `UPDATE prompts
           SET is_active = false, updated_at = now()
           WHERE feature_name = $1 AND is_active = true AND id <> $2`,
          [target.feature_name, id]
        );
      }

      const updRes = await client.query(
        `UPDATE prompts
         SET is_active = $1, updated_at = now()
         WHERE id = $2
         RETURNING id, feature_name, prompt_text, version, is_active, created_at, updated_at`,
        [Boolean(isActive), id]
      );

      await client.query('COMMIT');
      return updRes.rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },
};
