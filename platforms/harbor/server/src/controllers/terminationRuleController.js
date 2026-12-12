const { Types } = require('mongoose');
const TerminationRule = require('../models/TerminationRule');
const terminationService = require('../services/terminationService');
const logger = require('../utils/logger');
const { ruleUpdate } = require('../utils/ruleUpdate');

class TerminationRuleController {
  async getTerminationRules(req, res) {
    try {
      const { routeId, active } = req.query;
      const query = {};

      if (routeId !== undefined && (typeof routeId !== 'string' || !/^[a-f0-9]{24}$/i.test(routeId))) return res.status(400).json({ error: 'Invalid route ID' });
      if (routeId) query.routeId = new Types.ObjectId(routeId);
      if (active !== undefined) query.active = active === 'true';

      const rules = await TerminationRule.find(query)
        .populate('routeId', 'name path')
        .sort({ priority: -1, createdAt: -1 });

      res.json({ data: rules });
    } catch (error) {
      logger.error('Get termination rules error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to retrieve termination rules',
        correlationId: req.correlationId,
      });
    }
  }

  async createTerminationRule(req, res) {
    try {
      const rule = new TerminationRule(req.body);
      await rule.save();
      res.status(201).json({ data: rule });
    } catch (error) {
      logger.error('Create termination rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to create termination rule',
        correlationId: req.correlationId,
      });
    }
  }

  async updateTerminationRule(req, res) {
    try {
      const { id } = req.params;
      const update = ruleUpdate(req.body, ["routeId","priority","conditions","action","responseCode","responseBody","redirectUrl","logReason","active"]);
      if (!update) return res.status(400).json({ error: 'Invalid rule update' });
      const rule = await TerminationRule.findByIdAndUpdate(id, { $set: update }, {
        new: true,
        runValidators: true,
      });

      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Termination rule not found',
          correlationId: req.correlationId,
        });
      }

      res.json({ data: rule });
    } catch (error) {
      logger.error('Update termination rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to update termination rule',
        correlationId: req.correlationId,
      });
    }
  }

  async deleteTerminationRule(req, res) {
    try {
      const { id } = req.params;
      const rule = await TerminationRule.findByIdAndDelete(id);

      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Termination rule not found',
          correlationId: req.correlationId,
        });
      }

      res.status(204).send();
    } catch (error) {
      logger.error('Delete termination rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to delete termination rule',
        correlationId: req.correlationId,
      });
    }
  }

  async testTerminationRule(req, res) {
    try {
      const { id } = req.params;
      const { sampleRequest } = req.body;

      const rule = await TerminationRule.findById(id);
      if (!rule) {
        return res.status(404).json({
          error: 'Not Found',
          message: 'Termination rule not found',
          correlationId: req.correlationId,
        });
      }

      const result = await terminationService.checkTermination(
        { ...sampleRequest, correlationId: req.correlationId },
        rule.routeId.toString()
      );

      res.json({
        data: {
          wouldTerminate: result.shouldTerminate,
          responseCode: result.responseCode,
          responseBody: result.responseBody,
          reason: result.reason,
        },
      });
    } catch (error) {
      logger.error('Test termination rule error:', error);
      res.status(500).json({
        error: 'Internal Server Error',
        message: 'Failed to test termination rule',
        correlationId: req.correlationId,
      });
    }
  }
}

module.exports = new TerminationRuleController();
