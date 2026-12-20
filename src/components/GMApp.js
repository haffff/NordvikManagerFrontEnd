import { useState, useEffect } from "react";
import { LoginPanel } from "./auth/LoginPanel";
import { MainApp } from "./MainApp";
import WebHelper from "../helpers/WebHelper";
import TokenStore from "../helpers/TokenStore";
import UtilityHelper from "../helpers/UtilityHelper";
import { RegisterForm } from "./gameLobby/RegisterForm";
import { toaster } from "./ui/toaster";
import CentralSettings from "./CentralSettings";

export const GMApp = () => {
  const [loggedIn, setLoggedIn] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isInvitationRequired, setIsInvitationRequired] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  // An invite link opens the register form; whoever has an account goes on to the login.
  const [usingInvite, setUsingInvite] = useState(true);

  const [inviteCode] = useState(() => {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get("code");
  });

  useEffect(() => {
    WebHelper.getAsync("meta").then((meta) => {
      if (meta?.isInvitationRequired !== undefined) {
        setIsInvitationRequired(meta.isInvitationRequired);
        CentralSettings.loadMeta(meta);
      }
      setPasswordRecovery(meta?.passwordRecovery === true);
    });

    WebHelper.getNoResp(
      "user/checklogin",
      () => { setLoggedIn(true); setIsCheckingAuth(false); },
      () => { setLoggedIn(false); setIsCheckingAuth(false); },
      () => {
        setLoggedIn(false);
        setIsCheckingAuth(false);
        toaster.create(UtilityHelper.GenerateConnectionErrorToast());
      }
    );
  }, []);

  if (isCheckingAuth) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        Loading...
      </div>
    );
  }

  if (loggedIn) return <MainApp onAuthRequired={() => { TokenStore.clear(); setLoggedIn(false); }} />;
  if (inviteCode && usingInvite) return <RegisterForm code={inviteCode} requiresCode={true} onBack={() => setUsingInvite(false)} />;
  if (showRegister) return <RegisterForm requiresCode={isInvitationRequired} onBack={() => setShowRegister(false)} />;
  return <LoginPanel OnSuccess={() => setLoggedIn(true)} onRegister={() => setShowRegister(true)} passwordRecovery={passwordRecovery} />;
};

export default GMApp;
