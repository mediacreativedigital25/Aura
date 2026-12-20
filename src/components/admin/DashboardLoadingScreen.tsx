import React, { useState, useCallback } from 'react';
import { DotLottieReact } from '@lottiefiles/dotlottie-react';
import type { DotLottie } from '@lottiefiles/dotlottie-react';

interface DashboardLoadingScreenProps {
  message?: string;
  studioName?: string;
}

const DASHBOARD_LOADING_LOTTIE_URL =
  'https://lottie.host/ddc2cf0d-c08c-4897-a300-21640bfe4bc8/iiirGVrdzA.lottie';

export const DashboardLoadingScreen: React.FC<DashboardLoadingScreenProps> = ({
  message = 'Memeriksa sesi akun...',
  studioName,
}) => {
  const [loadFailed, setLoadFailed] = useState(false);

  const dotLottieRefCallback = useCallback((dotLottie: DotLottie | null) => {
    if (!dotLottie) return;
    const handleLoadError = () => setLoadFailed(true);
    dotLottie.addEventListener('loadError', handleLoadError);
    return () => {
      dotLottie.removeEventListener('loadError', handleLoadError);
    };
  }, []);

  return (
    <div
      className="min-h-screen w-full bg-[#FAFAFB] flex flex-col items-center justify-center gap-3 p-6 font-sans dashboard-font"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="w-40 h-40 flex items-center justify-center">
        {loadFailed ? (
          <div className="w-10 h-10 rounded-full border-3 border-[#E6EBF1] border-t-[#1677FF] animate-spin" />
        ) : (
          <DotLottieReact
            src={DASHBOARD_LOADING_LOTTIE_URL}
            loop
            autoplay
            dotLottieRefCallback={dotLottieRefCallback}
            className="w-full h-full"
          />
        )}
      </div>
      <div className="text-center space-y-1">
        {studioName && (
          <p className="font-serif text-lg text-[#262626] tracking-tight">
            {studioName}
          </p>
        )}
        <p className="text-xs font-medium text-[#595959]">{message}</p>
      </div>
    </div>
  );
};
