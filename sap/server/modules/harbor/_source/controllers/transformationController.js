const { Types } = require('mongoose');
const TransformationRule = require('../models/TransformationRule');
const transformationService = require('../services/transformationService');
const logger = require('../utils/logger');
const { ruleUpdate } = require('../utils/ruleUpdate');

class TransformationController {
  async getTransformationRules(req, res) {
    try {
      const { routeId, type, active } = req.query;
      const query = {};

      if (routeId !== undefined && (typeof routeId !== 'string' || !/^[a-f0-9]{24}$/i.test(routeId))) return res.status(400).json({ error: 'Invalid route ID' });
      if (routeId) query.routeId = new Types.ObjectId(routeId);
      if (type !== undefined && typeof type !== 'string') return res.status(400).json({ error: 'Invalid rule type' });
      if (type === 'request') query.type = 'request';
      else if (type === 'response') query.type = 'response';
      else if (type) return res.status(400).json({ error: 'Invalid rule type' });
      if (active !== undefined) query.active = active === 'true';

      const rules = await TransformationRule.find(query)
        .populate('routeId', 'name path')
        .sort({ priority: 1, createdAt: -1 });

      res.json({ data: rules });
    } catch (error) {
      logger.error('Get transformation rules error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to retrieve transformation rules',
        correlationId: req.correlationId,
      });
    }
  }

  async createTransformationRule(req, res) {
    try {
      const rule = new TransformationRule(req.body);
      await rule.save();
      res.status(201).json({ data: rule });
    } catch (error) {
      logger.error('Create transformation rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to create transformation rule',
        correlationId: req.correlationId,
      });
    }
  }

  async updateTransformationRule(req, res) {
    try {
      const { id } = req.params;
      const update = ruleUpdate(req.body, ["routeId","type","actions","priority","active"]);
      if (!update) return res.status(400).json({ error: 'Invalid rule update' });
      const rule = await TransformationRule.findByIdAndUpdate(id, { $set: update }, {
        new: true,
        runValidators: true,
      });

      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Transformation rule not found',
          correlationId: req.correlationId,
        });
      }

      res.json({ data: rule });
    } catch (error) {
      logger.error('Update transformation rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to update transformation rule',
        correlationId: req.correlationId,
      });
    }
  }

  async deleteTransformationRule(req, res) {
    try {
      const { id } = req.params;
      const rule = await TransformationRule.findByIdAndDelete(id);

      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Transformation rule not found',
          correlationId: req.correlationId,
        });
      }

      res.status(204).send();
    } catch (error) {
      logger.error('Delete transformation rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to delete transformation rule',
        correlationId: req.correlationId,
      });
    }
  }

  async testTransformationRule(req, res) {
    try {
      const { id } = req.params;
      const { sampleData } = req.body;

      const rule = await TransformationRule.findById(id);
      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Transformation rule not found',
          correlationId: req.correlationId,
        });
      }

      const transformedData = transformationService.transformRequest(
        { body: sampleData },
        [rule]
      );

      res.json({
        data: {
          original: sampleData,
          transformed: transformedData.body,
        },
      });
    } catch (error) {
      logger.error('Test transformation rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to test transformation rule',
        correlationId: req.correlationId,
      });
    }
  }
}

module.exports = new TransformationController();
