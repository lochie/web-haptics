import { createContext, useContext, useState } from "react";

type AppContextValue = {
  debug: boolean;
  setDebug: (debug: boolean) => void;
  /** Experimental multi-tick patterns on iOS (saved across visits). */
  iosPatterns: boolean;
  setIosPatterns: (on: boolean) => void;
};

const PATTERNS_KEY = "web-haptics:ios-patterns";

const AppContext = createContext<AppContextValue | null>(null);

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return ctx;
};

export const AppProvider = ({ children }: { children: React.ReactNode }) => {
  const [debug, setDebug] = useState(() => !("ontouchstart" in window));
  const [iosPatterns, setPatternsState] = useState(
    () => localStorage.getItem(PATTERNS_KEY) === "1",
  );
  const setIosPatterns = (on: boolean) => {
    setPatternsState(on);
    if (on) localStorage.setItem(PATTERNS_KEY, "1");
    else localStorage.removeItem(PATTERNS_KEY);
  };

  return (
    <AppContext.Provider
      value={{ debug, setDebug, iosPatterns, setIosPatterns }}
    >
      {children}
    </AppContext.Provider>
  );
};
