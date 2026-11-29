const { errorResponse } = require('../utils/response');

const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    try {
      const parsed = schema.parse(req[property]);
      req[property] = parsed;
      next();
    } catch (error) {
      const issues = error.errors ? error.errors.map(err => ({
        field: err.path.join('.'),
        message: err.message,
      })) : [{ message: error.message }];

      return errorResponse(
        res,
        'Validation failed for input data',
        400,
        'VALIDATION_ERROR',
        issues
      );
    }
  };
};

module.exports = { validate };
