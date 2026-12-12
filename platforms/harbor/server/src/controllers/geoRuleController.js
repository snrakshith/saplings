const { Types } = require('mongoose');
const GeoBlockRule = require('../models/GeoBlockRule');
const logger = require('../utils/logger');
const { ruleUpdate } = require('../utils/ruleUpdate');

class GeoRuleController {
  async getGeoRules(req, res) {
    try {
      const { routeId, type, active } = req.query;
      const query = {};

      if (routeId !== undefined && (typeof routeId !== 'string' || !/^[a-f0-9]{24}$/i.test(routeId))) return res.status(400).json({ error: 'Invalid route ID' });
      if (routeId) query.routeId = new Types.ObjectId(routeId);
      if (type !== undefined && typeof type !== 'string') return res.status(400).json({ error: 'Invalid rule type' });
      if (type === 'whitelist') query.type = 'whitelist';
      else if (type === 'blacklist') query.type = 'blacklist';
      else if (type) return res.status(400).json({ error: 'Invalid rule type' });
      if (active !== undefined) query.active = active === 'true';

      const rules = await GeoBlockRule.find(query)
        .populate('routeId', 'name path')
        .sort({ createdAt: -1 });

      res.json({ data: rules });
    } catch (error) {
      logger.error('Get geo rules error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to retrieve geo rules',
        correlationId: req.correlationId,
      });
    }
  }

  async createGeoRule(req, res) {
    try {
      const rule = new GeoBlockRule(req.body);
      await rule.save();
      res.status(201).json({ data: rule });
    } catch (error) {
      logger.error('Create geo rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to create geo rule',
        correlationId: req.correlationId,
      });
    }
  }

  async updateGeoRule(req, res) {
    try {
      const { id } = req.params;
      const update = ruleUpdate(req.body, ["routeId","action","countries","type","active","reason"]);
      if (!update) return res.status(400).json({ error: 'Invalid rule update' });
      const rule = await GeoBlockRule.findByIdAndUpdate(id, { $set: update }, {
        new: true,
        runValidators: true,
      });

      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Geo rule not found',
          correlationId: req.correlationId,
        });
      }

      res.json({ data: rule });
    } catch (error) {
      logger.error('Update geo rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to update geo rule',
        correlationId: req.correlationId,
      });
    }
  }

  async deleteGeoRule(req, res) {
    try {
      const { id } = req.params;
      const rule = await GeoBlockRule.findByIdAndDelete(id);

      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Geo rule not found',
          correlationId: req.correlationId,
        });
      }

      res.status(204).send();
    } catch (error) {
      logger.error('Delete geo rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to delete geo rule',
        correlationId: req.correlationId,
      });
    }
  }
}

module.exports = new GeoRuleController();
