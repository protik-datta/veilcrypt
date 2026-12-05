import ReactGA from "react-ga4";

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID;

export const initAnalytics = (): void => {
  if (!GA_ID) {
    console.warn("Google Analytics ID is missing");
    return;
  }

  ReactGA.initialize(GA_ID);
};

// Events carry no caller-supplied parameters: file names and passwords cannot be attached.
export const trackEvent = (eventName: string): void => {
  if (!GA_ID) return;
  ReactGA.event(eventName);
};
