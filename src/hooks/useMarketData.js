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

import {
  getPumpCurveStatuses,
} from "../lib/pumpCurve";

const GRADUATION_THRESHOLD = 70;

export default function useMarketData() {
  const [tokens, setTokens] = useState([]);
  const [latestProfiles, setLatestProfiles] = useState([]);
  const [latestBoosted, setLatestBoosted] = useState([]);
  const [topBoosted, setTopBoosted] = useState([]);

  const [graduatingTokens, setGraduatingTokens] =
    useState([]);

  const [graduationLoading, setGraduationLoading] =
    useState(true);

  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const searchRequest = useRef(0);
  const graduationRequest = useRef(0);

  const loadGraduatingTokens = useCallback(
    async (latest = [], top = []) => {
      const requestId = ++graduationRequest.current;

      const candidates = [
        ...(Array.isArray(latest) ? latest : []),
        ...(Array.isArray(top) ? top : []),
      ];

      const uniqueTokens = new Map();

      candidates.forEach((token) => {
        const mint =
          token?.mint ||
          token?.address ||
          token?.tokenAddress;

        if (
          typeof mint === "string" &&
          mint.trim()
        ) {
          uniqueTokens.set(mint.trim(), {
            ...token,
            mint: mint.trim(),
          });
        }
      });

      const candidateTokens = [
        ...uniqueTokens.values(),
      ].slice(0, 100);

      if (!candidateTokens.length) {
        if (requestId === graduationRequest.current) {
          setGraduatingTokens([]);
          setGraduationLoading(false);
        }

        return [];
      }

      setGraduationLoading(true);

      try {
        const statuses = await getPumpCurveStatuses(
          candidateTokens.map((token) => token.mint)
        );

        if (requestId !== graduationRequest.current) {
          return [];
        }

        const tokenMap = new Map(
          candidateTokens.map((token) => [
            token.mint,
            token,
          ])
        );

        const verifiedTokens = statuses
          .filter(
            (curve) =>
              curve.complete ||
              curve.progress >= GRADUATION_THRESHOLD
          )
          .map((curve) => {
            const original = tokenMap.get(curve.mint);

            if (!original) return null;

            return {
              ...original,
              address: curve.mint,
              mint: curve.mint,
              curveAddress: curve.curveAddress,
              graduationProgress: curve.progress,
              graduated: curve.complete,
              bondingCurveComplete: curve.complete,
              realTokenReserves:
                curve.realTokenReserves,
              realSolReserves:
                curve.realSolReserves,
            };
          })
          .filter(Boolean)
          .sort((a, b) => {
            if (a.graduated && !b.graduated) return 1;
            if (!a.graduated && b.graduated) return -1;

            return (
              Number(b.graduationProgress) -
              Number(a.graduationProgress)
            );
          });

        setGraduatingTokens(verifiedTokens);

        return verifiedTokens;
      } catch (err) {
        console.error(
          "Graduation tracker error:",
          err
        );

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

    let latestData = [];
    let topData = [];

    if (profiles.status === "fulfilled") {
      setLatestProfiles(profiles.value);
    }

    if (latest.status === "fulfilled") {
      latestData = latest.value;
      setLatestBoosted(latestData);
    }

    if (top.status === "fulfilled") {
      topData = top.value;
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

    await loadGraduatingTokens(
      latestData,
      topData
    );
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
        setError(
          err?.message || "Token search failed."
        );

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

  useEffect(() => {
    if (!latestBoosted.length && !topBoosted.length) {
      return;
    }

    const interval = setInterval(() => {
      loadGraduatingTokens(
        latestBoosted,
        topBoosted
      );
    }, 30000);

    return () => clearInterval(interval);
  }, [
    latestBoosted,
    topBoosted,
    loadGraduatingTokens,
  ]);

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
