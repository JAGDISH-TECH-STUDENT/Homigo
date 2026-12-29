const Redis = require("ioredis");
const apicacheModule = require("apicache");

let redis = null;
let cache = null;
let apicacheInstance = null;

if (process.env.REDIS_URL) {
    redis = new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: 3,
        retryDelayOnFailover: 100,
        lazyConnect: true,
        enableReadyCheck: true,
        connectionName: "homigo-api"
    });

    redis.on("error", (err) => {
        console.log("Redis connection error:", err.message);
    });

    redis.on("connect", () => {
        console.log("Connected to Redis");
    });

    apicacheInstance = apicacheModule.newInstance();
    apicacheInstance.options({ redisClient: redis });
    cache = apicacheInstance.middleware;
} else {
    apicacheInstance = apicacheModule.newInstance();
    cache = apicacheInstance.middleware;
}

function clearCache(target) {
    try {
        if (apicacheInstance && typeof apicacheInstance.clear === "function") {
            apicacheInstance.clear(target);
        }
        if (typeof apicacheModule.clear === "function") {
            apicacheModule.clear(target);
        }
        if (redis && !target) {
            redis.flushdb().catch(() => {});
        }
    } catch (e) {
        // fail silently
    }
}

module.exports = { cache, redis, apicache: apicacheInstance, clearCache };
