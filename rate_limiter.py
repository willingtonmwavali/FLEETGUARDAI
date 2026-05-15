"""
Rate Limiting Middleware for FleetGuard AI
Prevents brute force attacks and API abuse
"""

from fastapi import Request, HTTPException, status
from fastapi.responses import JSONResponse
from datetime import datetime, timedelta
from typing import Dict, Tuple
import time


class RateLimiter:
    """
    In-memory rate limiter with sliding window
    For production, use Redis for distributed rate limiting
    """
    
    def __init__(self):
        # Store: {ip_address: [(timestamp, endpoint), ...]}
        self.request_history: Dict[str, list] = {}
        
        # Rate limits per endpoint
        self.limits = {
            "/api/v1/auth/login": (5, 300),  # 5 requests per 5 minutes
            "/api/v1/auth/register": (3, 3600),  # 3 requests per hour
            "/api/v1/sensors/": (100, 3600),  # 100 requests per hour
            "default": (100, 3600),  # 100 requests per hour (default)
        }
    
    def _clean_old_requests(self, ip: str, window_seconds: int):
        """Remove requests older than the time window"""
        if ip not in self.request_history:
            return
        
        cutoff = time.time() - window_seconds
        self.request_history[ip] = [
            (ts, endpoint) for ts, endpoint in self.request_history[ip]
            if ts > cutoff
        ]
    
    def is_rate_limited(self, ip: str, endpoint: str) -> Tuple[bool, int]:
        """
        Check if request should be rate limited
        
        Returns:
            (is_limited, retry_after_seconds)
        """
        # Get limit for this endpoint
        max_requests, window_seconds = self.limits.get(
            endpoint, 
            self.limits["default"]
        )
        
        # Clean old requests
        self._clean_old_requests(ip, window_seconds)
        
        # Count recent requests to this endpoint
        if ip in self.request_history:
            endpoint_requests = [
                ts for ts, ep in self.request_history[ip]
                if ep == endpoint
            ]
            
            if len(endpoint_requests) >= max_requests:
                # Calculate retry after
                oldest_request = min(endpoint_requests)
                retry_after = int(window_seconds - (time.time() - oldest_request))
                return True, max(retry_after, 1)
        
        # Record this request
        if ip not in self.request_history:
            self.request_history[ip] = []
        
        self.request_history[ip].append((time.time(), endpoint))
        
        return False, 0


# Global rate limiter instance
rate_limiter = RateLimiter()


async def rate_limit_middleware(request: Request, call_next):
    """
    Middleware to apply rate limiting to all requests
    """
    # Get client IP
    client_ip = request.client.host
    
    # Get endpoint path
    endpoint = request.url.path
    
    # Check rate limit
    is_limited, retry_after = rate_limiter.is_rate_limited(client_ip, endpoint)
    
    if is_limited:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={
                "detail": "Too many requests. Please try again later.",
                "retry_after": retry_after
            },
            headers={
                "Retry-After": str(retry_after)
            }
        )
    
    # Process request
    response = await call_next(request)
    return response


# Redis-based rate limiter (for production)
class RedisRateLimiter:
    """
    Production-ready rate limiter using Redis
    Supports distributed systems
    """
    
    def __init__(self, redis_client):
        self.redis = redis_client
        self.limits = {
            "login": (5, 300),
            "register": (3, 3600),
            "sensors": (100, 3600),
            "default": (100, 3600),
        }
    
    async def is_rate_limited(self, key: str, limit_type: str = "default") -> Tuple[bool, int]:
        """
        Check rate limit using Redis
        
        Args:
            key: Unique identifier (IP, user_id, etc.)
            limit_type: Type of limit to apply
            
        Returns:
            (is_limited, retry_after_seconds)
        """
        max_requests, window_seconds = self.limits.get(limit_type, self.limits["default"])
        
        redis_key = f"rate_limit:{limit_type}:{key}"
        
        # Get current count
        current = await self.redis.get(redis_key)
        
        if current is None:
            # First request - set counter with expiry
            await self.redis.setex(redis_key, window_seconds, 1)
            return False, 0
        
        current = int(current)
        
        if current >= max_requests:
            # Rate limited - get TTL for retry_after
            ttl = await self.redis.ttl(redis_key)
            return True, max(ttl, 1)
        
        # Increment counter
        await self.redis.incr(redis_key)
        return False, 0


# Usage in main.py:
"""
from app.utils.rate_limiter import rate_limit_middleware

app = FastAPI(...)

# Add rate limiting middleware
app.middleware("http")(rate_limit_middleware)
"""
