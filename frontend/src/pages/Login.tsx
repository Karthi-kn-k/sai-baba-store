import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { authApi } from "../api";
import { encryptPassword } from "../utils/crypto";
import { 
  Mail, Lock, User, Phone, ArrowRight, LoaderCircle,
  Eye, EyeOff 
} from "lucide-react";

export const Login: React.FC = () => {
  const { login } = useAuth();
  const { showToast } = useToast();
  
  // Modes: PASSWORD_LOGIN | SIGNUP
  const [authMode, setAuthMode] = useState<"PASSWORD_LOGIN" | "SIGNUP">("PASSWORD_LOGIN");
  const [loading, setLoading] = useState(false);
  
  // Shared fields
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Signup fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  // Validation Error States
  const [nameError, setNameError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [identifierError, setIdentifierError] = useState("");
  const [loginError, setLoginError] = useState("");

  const handleIdentifierChange = (val: string) => {
    setIdentifier(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setIdentifierError("");
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^[6-9]\d{9}$/;

    if (trimmed.includes("@")) {
      if (!emailRegex.test(trimmed)) {
        setIdentifierError("Enter a valid email address (e.g. user@gmail.com).");
      } else {
        setIdentifierError("");
      }
    } else if (/^\d+$/.test(trimmed)) {
      if (!phoneRegex.test(trimmed)) {
        setIdentifierError("Enter a valid 10-digit Indian mobile number (6-9).");
      } else {
        setIdentifierError("");
      }
    } else {
      setIdentifierError("Enter a valid email address or 10-digit Indian mobile number.");
    }
  };

  // Validation Handlers
  const handleNameChange = (val: string) => {
    setName(val);
    if (!val.trim()) setNameError("Full Name is required.");
    else setNameError("");
  };

  const handleEmailChange = (val: string) => {
    setEmail(val);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!val.trim()) setEmailError("Email address is required.");
    else if (!emailRegex.test(val.trim())) setEmailError("Enter a valid email address.");
    else setEmailError("");
  };

  const handlePhoneChange = (val: string) => {
    const numericOnly = val.replace(/\D/g, "").slice(0, 10);
    setPhone(numericOnly);
    const phoneRegex = /^[6-9]\d{9}$/;
    if (!numericOnly) setPhoneError("Mobile number is required.");
    else if (!phoneRegex.test(numericOnly)) setPhoneError("Enter a valid 10-digit Indian mobile number (6-9).");
    else setPhoneError("");
  };

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/;
    if (!val) setPasswordError("Password is required.");
    else if (authMode === "SIGNUP" && !strongPasswordRegex.test(val)) {
      setPasswordError("Min 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special character (@$!%*?&#).");
    } else {
      setPasswordError("");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoginError("");

    if (authMode === "PASSWORD_LOGIN") {
      if (!identifier.trim() || !password) {
        showToast("Check your email or mobile number and password.", "warning");
        return;
      }

      setLoading(true);
      try {
        const encryptedPassword = encryptPassword(password);
        await login({ email: identifier.trim(), password: encryptedPassword });
        showToast("Signed in successfully!", "success");
      } catch (err: any) {
        setLoginError(err.message || "Sign-in failed. Please try again.");
      } finally {
        setLoading(false);
      }
    } 
    
    else if (authMode === "SIGNUP") {
      if (nameError || emailError || phoneError || passwordError || !name || !email || !phone || !password) {
        showToast("Please fill in all registration fields correctly.", "warning");
        return;
      }

      setLoading(true);
      try {
        const encryptedPassword = encryptPassword(password);
        await authApi.signup({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password: encryptedPassword,
          role: "CUSTOMER"
        });
        showToast("Account created successfully! Signing in...", "success");
        await login({ email: email.trim(), password: encryptedPassword });
      } catch (err: any) {
        showToast(err.message || "Signup failed.", "error");
      } finally {
        setLoading(false);
      }
    }
  };

  const toggleAuthMode = (mode: typeof authMode) => {
    setAuthMode(mode);
    setLoginError("");
    setPassword("");
    setShowPassword(false);
    setNameError(""); setEmailError(""); setPhoneError("");
    setPasswordError(""); setIdentifierError("");
  };

  const signup = authMode === "SIGNUP";
  const [helpOpen, setHelpOpen] = useState(false);
  const [visited, setVisited] = useState<Record<string, boolean>>({});
  const fields = signup ? [
    { id: "name", label: "Full name", placeholder: "Your name", icon: User, value: name, change: handleNameChange, error: nameError, type: "text", auto: "name" },
    { id: "email", label: "Email address", placeholder: "you@example.com", icon: Mail, value: email, change: handleEmailChange, error: emailError, type: "email", auto: "email" },
    { id: "phone", label: "Mobile number", placeholder: "10-digit mobile number", icon: Phone, value: phone, change: handlePhoneChange, error: phoneError, type: "tel", auto: "tel-national" }
  ] : [
    { id: "login", label: "Email or mobile number", placeholder: "Enter email or mobile number", icon: User, value: identifier, change: handleIdentifierChange, error: identifierError, type: "text", auto: "username" }
  ];
  fields.push({
    id: "password", label: "Password", placeholder: signup ? "Create a password" : "Enter your password",
    icon: Lock, value: password, change: handlePasswordChange, error: passwordError,
    type: showPassword ? "text" : "password", auto: signup ? "new-password" : "current-password"
  });

  return (
    <main className="welcome">
      <div className="welcome-panel">
        <div className="welcome-art">
          <img src="/images/sai-welcome.webp" alt="Shirdi Sai Baba raising his hand in blessing" fetchPriority="high" />
        </div>
        <section className="welcome-content" aria-labelledby="store-name">
          <div className="welcome-brand">
            <div className="flower-rule"><img src="/images/lotus.svg" alt="" /></div>
            <h1 id="store-name">Sai Baba Store</h1>
            <p>Your neighbourhood grocery store</p>
          </div>
          <div className="welcome-tabs">
            {(["PASSWORD_LOGIN", "SIGNUP"] as const).map(mode => (
              <button type="button" key={mode} disabled={loading} aria-pressed={mode === authMode}
                onClick={() => {
                  if (mode !== authMode) {
                    toggleAuthMode(mode);
                    setVisited({});
                    setHelpOpen(false);
                    if (mode === "PASSWORD_LOGIN") handleIdentifierChange(identifier);
                  }
                }}>
                {mode === "SIGNUP" ? "Create account" : "Sign in"}
              </button>
            ))}
          </div>
          <form onInput={() => setLoginError("")} onSubmit={e => {
            setVisited(Object.fromEntries(fields.map(field => [field.id, true])));
            handleSubmit(e);
          }}>
            {fields.map(({ id, label, icon: Icon, value, change, error, type, placeholder, auto }) => {
              const invalid = !!error && !!visited[id];
              return (
                <div className="welcome-field" key={id}>
                  <div className="welcome-label">
                    <label htmlFor={id}>{label}</label>
                    {id === "password" && !signup && (
                      <button type="button" aria-expanded={helpOpen} onClick={() => setHelpOpen(!helpOpen)}>Forgot password?</button>
                    )}
                  </div>
                  <div className="welcome-input">
                    <Icon size={18} aria-hidden="true" />
                    <input id={id} name={id} type={type} placeholder={placeholder} autoComplete={auto} required
                      value={value} aria-invalid={invalid} aria-describedby={invalid ? id + "-error" : undefined}
                      onChange={e => change(e.target.value)} onBlur={() => setVisited(v => ({ ...v, [id]: true }))} />
                    {id === "password" && (
                      <button type="button" aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword(prev => !prev)}>
                        {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                      </button>
                    )}
                  </div>
                  {invalid && <p id={id + "-error"} role="alert">{error}</p>}
                  {id === "password" && helpOpen && <p>Please contact the store owner to reset your password.</p>}
                  {id === "password" && signup && !invalid && <p>Use 8+ characters with uppercase, lowercase, a number and a symbol (@$!%*?&amp;#).</p>}
                </div>
              );
            })}
            {loginError && <p className="mt-3 text-sm text-red-800" role="alert">{loginError}</p>}
            <button className="welcome-submit" disabled={loading}>
              {loading ? <><LoaderCircle className="animate-spin" size={19} /> {signup ? "Creating account…" : "Signing in…"}</>
                : <>{signup ? "Create account" : "Sign in"} <ArrowRight size={19} /></>}
            </button>
            {!signup && <p className="mt-3 text-center text-xs text-stone-600">Customers and admins use the same sign-in.</p>}
          </form>
          <div className="welcome-motto">Shraddha <span>✦</span> Saburi</div>
        </section>
      </div>
    </main>
  );
};
