import { createContext, useContext } from 'react';

// A live, non-persisted view of the existing Alfa review queue.
export const PendingReviewCountContext = createContext(0);
export const usePendingReviewCount = () => useContext(PendingReviewCountContext);
