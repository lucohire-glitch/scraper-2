import { PromptModel } from '../models/promptModel.js';

export async function listPrompts(_req, res) {
  try {
    const prompts = await PromptModel.listFeaturesSummary();
    return res.json({ success: true, prompts });
  } catch (err) {
    console.error('[PROMPTS] listPrompts error:', err);
    return res.status(500).json({ error: 'Failed to load prompts' });
  }
}

export async function getPromptHistory(req, res) {
  try {
    const featureName = String(req.params.featureName || '').trim();
    if (!featureName) {
      return res.status(400).json({ error: 'featureName is required' });
    }
    const versions = await PromptModel.getHistoryByFeature(featureName);
    return res.json({ success: true, feature_name: featureName, versions });
  } catch (err) {
    console.error('[PROMPTS] getPromptHistory error:', err);
    return res.status(500).json({ error: 'Failed to load prompt version history' });
  }
}

export async function updatePrompt(req, res) {
  try {
    const featureName = String(req.params.featureName || '').trim();
    const { prompt_text, is_active } = req.body || {};
    if (!featureName) {
      return res.status(400).json({ error: 'featureName is required' });
    }
    if (typeof prompt_text !== 'string' || !prompt_text.trim()) {
      return res.status(400).json({ error: 'prompt_text is required and cannot be empty' });
    }

    const activeFlag = is_active === undefined ? true : Boolean(is_active);
    const prompt = await PromptModel.saveNewVersion(featureName, prompt_text.trim(), activeFlag);
    const versions = await PromptModel.getHistoryByFeature(featureName);

    return res.json({
      success: true,
      message: `Saved as version v${prompt.version}`,
      prompt,
      versions,
    });
  } catch (err) {
    console.error('[PROMPTS] updatePrompt error:', err);
    return res.status(500).json({ error: 'Failed to save prompt version' });
  }
}

export async function togglePromptVersion(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Valid prompt version id is required' });
    }
    const { is_active } = req.body || {};
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active boolean is required' });
    }

    const prompt = await PromptModel.setVersionStatus(id, is_active);
    if (!prompt) {
      return res.status(404).json({ error: 'Prompt version not found' });
    }
    const versions = await PromptModel.getHistoryByFeature(prompt.feature_name);

    return res.json({
      success: true,
      message: `Version v${prompt.version} is now ${prompt.is_active ? 'Active' : 'Inactive'}`,
      prompt,
      versions,
    });
  } catch (err) {
    console.error('[PROMPTS] togglePromptVersion error:', err);
    return res.status(500).json({ error: 'Failed to update prompt version status' });
  }
}
