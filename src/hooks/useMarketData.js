
import { useCallback, useEffect, useRef, useState } from "react";

import {
  searchTokens,
  getLatestProfiles,
  getLatestBoostedTokens,
  getTopBoostedTokens,
} from "../lib/marketData";

export default function useMarketData() {
  const [tokens, setTokens] = useState([]);
  const [latestProfiles, setLatestProfiles] = useState([]);
  const [latestBoosted, setLatestBoosted] = useState([]);
  const [topBoosted, setTopBoosted] = useState([]);

  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const searchRequest = useRef(0);

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    setError("");

    const results = await Promise.allSettled([
      getLatestProfiles(),
      getLatestBoostedTokens(),
      getTopBoostedTokens(),
    ]);

    const [profiles, latest, top] = results;

    if (profiles.status === "fulfilled") {
      setLatestProfiles(profiles.value);
    }

    if (latest.status === "fulfilled") {
      setLatestBoosted(latest.value);
    }

    if (top.status === "fulfilled") {
      setTopBoosted(top.value);
    }

    const successful = results.some(
      (result) => result.status === "fulfilled"
    );

    if (!successful) {
      setError("Unable to load token discovery data. Please try again.");
    }

    setLoading(false);
  }, []);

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
  }, [loadDiscovery]);

  return {
    tokens,
    latestProfiles,
    latestBoosted,
    topBoosted,
    loading,
    searching,
    error,
    search,
    clearSearch,
    refresh,
  };
}
