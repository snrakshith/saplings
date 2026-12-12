import { getCorsConfig, getLoggingConfig } from "../utils/configLoader.js";

/**
 * Dynamic CORS middleware that uses api-access-config.json settings
 * @returns {Function} Express middleware function
 */
export const dynamicCors = (req, res, next) => {
  try {
    const corsConfig = getCorsConfig();
    const loggingConfig = getLoggingConfig();
    
    // If CORS is disabled in config, skip CORS handling
    if (!corsConfig.enabled) {
      return next();
    }
    
    const origin = req.headers.origin;
    const method = req.method;
    
    // Handle preflight requests
    if (method === 'OPTIONS') {
      // Check if origin is allowed
      const isAllowedOrigin = isOriginAllowed(origin, corsConfig.allowedOrigins, corsConfig.allowCredentials);
      
      if (!isAllowedOrigin) {
        if (loggingConfig.enabled) {
          console.log(`❌ CORS: Origin not allowed: ${origin}`);
        }
        return res.status(403).json({
          success: false,
          message: "CORS: Origin not allowed",
          origin: origin
        });
      }
      
      // Check if method is allowed
      const isAllowedMethod = corsConfig.allowedMethods.includes(method);
      
      if (!isAllowedMethod) {
        if (loggingConfig.enabled) {
          console.log(`❌ CORS: Method not allowed: ${method}`);
        }
        return res.status(405).json({
          success: false,
          message: "CORS: Method not allowed",
          method: method
        });
      }
      
      // Set CORS headers for preflight
      setCorsHeaders(res, corsConfig, origin);
      
      // Respond to preflight request
      return res.status(200).end();
    }
    
    // Handle actual requests
    const isAllowedOrigin = isOriginAllowed(origin, corsConfig.allowedOrigins, corsConfig.allowCredentials);
    const isAllowedMethod = corsConfig.allowedMethods.includes(method);
    
    if (!isAllowedOrigin) {
      if (loggingConfig.enabled) {
        console.log(`❌ CORS: Origin not allowed: ${origin} for ${method} ${req.path}`);
      }
      return res.status(403).json({
        success: false,
        message: "CORS: Origin not allowed",
        origin: origin,
        endpoint: `${method} ${req.path}`
      });
    }
    
    if (!isAllowedMethod) {
      if (loggingConfig.enabled) {
        console.log(`❌ CORS: Method not allowed: ${method} for ${origin}`);
      }
      return res.status(405).json({
        success: false,
        message: "CORS: Method not allowed",
        method: method
      });
    }
    
    // Set CORS headers for actual request
    setCorsHeaders(res, corsConfig, origin);
    
    if (loggingConfig.enabled) {
      console.log(`✅ CORS: Request allowed from ${origin} for ${method} ${req.path}`);
    }
    
    next();
  } catch (error) {
    console.error("❌ CORS middleware error:", error);
    return res.status(500).json({ success: false, message: 'CORS configuration error' });
  }
};

/**
 * Check if origin is allowed
 * @param {string} origin - Request origin
 * @param {Array} allowedOrigins - Array of allowed origins
 * @returns {boolean} True if origin is allowed
 */
const isOriginAllowed = (origin, allowedOrigins, allowCredentials = false) => {
  if (!origin) return true;
  if (typeof origin !== 'string' || origin === 'null') return false;
  // Credentialed cross-origin requests require an explicit, exact origin.
  if (allowedOrigins.includes(origin) && !origin.includes('*')) return true;
  if (allowCredentials) return false;
  if (allowedOrigins.includes('*')) return true;
  return allowedOrigins.some(allowed => {
    if (!allowed.includes('*')) return false;
    const pattern = allowed.split('*').map(part =>
      part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    ).join('[^./:]+');
    return new RegExp(`^${pattern}$`).test(origin);
  });
};

/**
 * Set CORS headers
 * @param {Object} res - Express response object
 * @param {Object} corsConfig - CORS configuration
 * @param {string} origin - Request origin
 */
const setCorsHeaders = (res, corsConfig, origin) => {
  res.vary('Origin');
  if (corsConfig.allowCredentials) {
    for (const allowed of corsConfig.allowedOrigins) {
      if (typeof allowed !== 'string' || allowed.includes('*')) continue;
      let parsed;
      try { parsed = new URL(allowed); } catch { continue; }
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== allowed) continue;
      if (allowed === origin) {
        res.set('Access-Control-Allow-Origin', parsed.origin);
        res.set('Access-Control-Allow-Credentials', 'true');
        break;
      }
    }
  } else if (origin && isOriginAllowed(origin, corsConfig.allowedOrigins, false)) {
    res.removeHeader('Access-Control-Allow-Credentials');
    res.set('Access-Control-Allow-Origin', corsConfig.allowedOrigins.includes('*') ? '*' : origin);
  }

  // Set Access-Control-Allow-Methods
  res.set('Access-Control-Allow-Methods', corsConfig.allowedMethods.join(', '));
  
  // Set Access-Control-Allow-Headers
  if (corsConfig.allowedHeaders) {
    res.set('Access-Control-Allow-Headers', corsConfig.allowedHeaders.join(', '));
  }
  
  // Set Access-Control-Max-Age for preflight caching
  if (corsConfig.maxAge) {
    res.set('Access-Control-Max-Age', corsConfig.maxAge.toString());
  }
  
  // Set Access-Control-Expose-Headers if specified
  if (corsConfig.exposedHeaders) {
    res.set('Access-Control-Expose-Headers', corsConfig.exposedHeaders.join(', '));
  }
};

/**
 * CORS middleware for specific routes
 * @param {Array} allowedOrigins - Array of allowed origins for this route
 * @returns {Function} Express middleware function
 */
export const routeSpecificCors = (allowedOrigins) => {
  return (req, res, next) => {
    try {
      const origin = req.headers.origin;
      const method = req.method;
      const corsConfig = getCorsConfig();
      const loggingConfig = getLoggingConfig();
      
      // Use route-specific origins or fall back to global config
      const originsToCheck = allowedOrigins || corsConfig.allowedOrigins;
      
      // Handle preflight requests
      if (method === 'OPTIONS') {
        const isAllowedOrigin = isOriginAllowed(origin, originsToCheck, corsConfig.allowCredentials);
        
        if (!isAllowedOrigin) {
          if (loggingConfig.enabled) {
            console.log(`❌ Route CORS: Origin not allowed: ${origin}`);
          }
          return res.status(403).json({
            success: false,
            message: "CORS: Origin not allowed for this route",
            origin: origin
          });
        }
        
        setCorsHeaders(res, { ...corsConfig, allowedOrigins: originsToCheck }, origin);
        return res.status(200).end();
      }
      
      // Handle actual requests
      const isAllowedOrigin = isOriginAllowed(origin, originsToCheck, corsConfig.allowCredentials);
      
      if (!isAllowedOrigin) {
        if (loggingConfig.enabled) {
          console.log(`❌ Route CORS: Origin not allowed: ${origin} for ${method} ${req.path}`);
        }
        return res.status(403).json({
          success: false,
          message: "CORS: Origin not allowed for this route",
          origin: origin,
          endpoint: `${method} ${req.path}`
        });
      }
      
      setCorsHeaders(res, { ...corsConfig, allowedOrigins: originsToCheck }, origin);
      
      if (loggingConfig.enabled) {
        console.log(`✅ Route CORS: Request allowed from ${origin} for ${method} ${req.path}`);
      }
      
      next();
    } catch (error) {
      console.error("❌ Route CORS middleware error:", error);
      return res.status(500).json({ success: false, message: 'CORS configuration error' });
    }
  };
};

/**
 * CORS middleware for API endpoints only
 * Applies CORS only to API routes
 */
export const apiCors = (req, res, next) => {
  // Only apply CORS to API routes
  if (req.path.startsWith('/api/')) {
    return dynamicCors(req, res, next);
  }
  
  // Skip CORS for non-API routes
  next();
};

/**
 * CORS middleware with custom error handling
 * @param {Function} errorHandler - Custom error handler function
 * @returns {Function} Express middleware function
 */
export const corsWithErrorHandler = (errorHandler) => {
  return (req, res, next) => {
    try {
      return dynamicCors(req, res, next);
    } catch (error) {
      if (errorHandler) {
        return errorHandler(error, req, res, next);
      }
      
      console.error("❌ CORS error:", error);
      return res.status(500).json({
        success: false,
        message: "CORS configuration error"
      });
    }
  };
};

/**
 * Development CORS middleware (more permissive)
 * Use this only in development environment
 */
export const devCors = (req, res, next) => {
  if (process.env.NODE_ENV === 'production') return dynamicCors(req, res, next);
  const config = getCorsConfig();
  const origin = req.headers.origin;
  const allowed = config.allowedOrigins ?? [];
  const credentialed = Boolean(config.allowCredentials && origin && allowed.includes(origin));
  setCorsHeaders(res, {
    ...config,
    allowedOrigins: credentialed ? allowed : ['*'],
    allowCredentials: credentialed,
    allowedMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    maxAge: 86400,
  }, origin);
  if (req.method === 'OPTIONS') return res.status(200).end();
  next();
};
