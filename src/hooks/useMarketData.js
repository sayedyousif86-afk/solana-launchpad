
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  searchTokens,
  getLatestProfiles,
  getLatestBoostedTokens,
  getTopBoostedTokens,
} from "../lib/marketData";

import { getPumpCurveStatuses } from "../lib/pumpCurve";

const GRADUATION_THRESHOLD = 70;

export default function useMarketData() {
  const [tokens, setTokens] = useState([]);
  const [latestProfiles, setLatestProfiles] = useState([]);
  const [latestBoosted, setLatestBoosted] = useState([]);
  const [topBoosted, setTopBoosted] = useState([]);
  const [graduatingTokens, setGraduatingTokens] = useState([]);

  const [loading, setLoading] = useState(true);
  const [graduationLoading, setGraduationLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const searchRequest = useRef(0);
  const graduationRequest = useRef(0);

  const loadGraduatingTokens = useCallback(
    async (latest = [], top = []) => {
      const requestId = ++graduationRequest.current;

      const candidates = [
        ...new Map(
          [...latest, ...top]
            .filter((token) => token?.mint)
            .map((token) => [token.mint, token])
        ).values(),
      ].slice(0, 100);

      if (!candidates.length) {
        setGraduatingTokens([]);
        setGraduationLoading(false);
        return [];
      }

      setGraduationLoading(true);

      try {
        const curves = await getPumpCurveStatuses(
          candidates.map((token) => token.mint)
        );

        if (requestId !== graduationRequest.current) return [];

        const tokenMap = new Map(
          candidates.map((token) => [token.mint, token])
        );

        const verified = curves
          .filter(
            (curve) =>
              curve.complete ||
              curve.progress >= GRADUATION_THRESHOLD
          )
          .map((curve) => ({
            ...tokenMap.get(curve.mint),
            ...curve,
            graduated: curve.complete,
            graduationProgress: curve.progress,
            status: curve.complete
              ? "Graduated"
              : "Approaching graduation",
            description: curve.complete
              ? "Pump.fun bonding curve completion verified on-chain."
              : `${curve.progress.toFixed(2)}% of the Pump.fun bonding curve completed.`,
          }))
          .sort((a, b) => {
            if (a.graduated !== b.graduated) {
              return a.graduated ? 1 : -1;
            }

            return b.graduationProgress - a.graduationProgress;
          });

        setGraduatingTokens(verified);
        return verified;
      } catch (err) {
        console.error("Graduation tracking error:", err);

        if (requestId === graduationRequest.current) {
          setGraduatingTokens([]);
        }

        return [];
      } finally {
        if (requestId === graduationRequest.current) {
          setGraduationLoading(false);
        }
      }
    },
    []
  );

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    setError("");

    const results = await Promise.allSettled([
      getLatestProfiles(),
      getLatestBoostedTokens(),
      getTopBoostedTokens(),
    ]);

    const [profiles, latest, top] = results;

    const latestData =
      latest.status === "fulfilled" ? latest.value : [];

    const topData =
      top.status === "fulfilled" ? top.value : [];

    if (profiles.status === "fulfilled") {
      setLatestProfiles(profiles.value);
    }

    if (latest.status === "fulfilled") {
      setLatestBoosted(latestData);
    }

    if (top.status === "fulfilled") {
      setTopBoosted(topData);
    }

    const successful = results.some(
      (result) => result.status === "fulfilled"
    );

    if (!successful) {
      setError(
        "Unable to load token discovery data. Please try again."
      );
    }

    setLoading(false);

    if (latest.status === "fulfilled" || top.status === "fulfilled") {
      await loadGraduatingTokens(latestData, topData);
    } else {
      setGraduatingTokens([]);
    }
  }, [loadGraduatingTokens]);

  const search = useCallback(async (query) => {
    const requestId = ++searchRequest.current;
    const value = String(query || "").trim();

    if (!value) {
      setTokens([]);
      setSearching(false);
      return [];
    }

    setSearching(true);
    setError("");

    try {
      const results = await searchTokens(value);

      if (requestId === searchRequest.current) {
        setTokens(results);
      }

      return results;
    } catch (err) {
      if (requestId === searchRequest.current) {
        setError(err?.message || "Token search failed.");
        setTokens([]);
      }

      return [];
    } finally {
      if (requestId === searchRequest.current) {
        setSearching(false);
      }
    }
  }, []);

  const clearSearch = useCallback(() => {
    searchRequest.current += 1;
    setTokens([]);
    setSearching(false);
    setError("");
  }, []);

  const refresh = useCallback(() => {
    return loadDiscovery();
  }, [loadDiscovery]);

  useEffect(() => {
    loadDiscovery();

    // Recheck verified bonding curves every 30 seconds.
    const interval = setInterval(() => {
      loadGraduatingTokens(
        latestBoosted,
        topBoosted
      );
    }, 30000);

    return () => clearInterval(interval);
  }, [loadDiscovery, loadGraduatingTokens, latestBoosted, topBoosted]);

  return {
    tokens,
    latestProfiles,
    latestBoosted,
    topBoosted,
    graduatingTokens,
    graduationLoading,
    loading,
    searching,
    error,
    search,
    clearSearch,
    refresh,
  };
}
