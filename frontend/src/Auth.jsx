import React, { useState, useEffect } from "react";
import "./Auth.css";

const API_BASE_URL = "http://localhost:8000";

function Auth({ onLogin }) {
  const [isLogin, setIsLogin] = useState(true); // Default to login mode
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [passwordRequirements, setPasswordRequirements] = useState([]);
  const [passwordStrength, setPasswordStrength] = useState({
    score: 0,
    feedback: []
  });
  const [loading, setLoading] = useState(false);
  const [generalError, setGeneralError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    fetchPasswordRequirements();
  }, []);

  useEffect(() => {
    if (password && !isLogin) {
      checkPasswordStrength();
    } else {
      setPasswordStrength({ score: 0, feedback: [] });
    }
  }, [password, isLogin]);

  const fetchPasswordRequirements = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/password_requirements`);
      const data = await res.json();
      setPasswordRequirements(data.requirements || []);
    } catch (err) {
      console.error("Failed to fetch password requirements:", err);
    }
  };

  const checkPasswordStrength = () => {
    const feedback = [];
    let score = 0;

    if (password.length >= 8) {
      score += 1;
    } else {
      feedback.push("At least 8 characters");
    }

    if (/[a-z]/.test(password)) {
      score += 1;
    } else {
      feedback.push("One lowercase letter");
    }

    if (/[A-Z]/.test(password)) {
      score += 1;
    } else {
      feedback.push("One uppercase letter");
    }

    if (/\d/.test(password)) {
      score += 1;
    } else {
      feedback.push("One number");
    }

    if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      score += 1;
    } else {
      feedback.push("One special character");
    }

    if (password.length > 12) {
      score += 0.5;
    }

    setPasswordStrength({ score, feedback });
  };

  const validateForm = () => {
    const newErrors = {};
    setGeneralError("");

    // Email validation
    const emailPattern = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!email.trim()) {
      newErrors.email = "Email is required";
    } else if (!emailPattern.test(email)) {
      newErrors.email = "Please enter a valid email address";
    }

    // Password validation
    if (!password) {
      newErrors.password = "Password is required";
    } else if (!isLogin) {
      if (password.length < 8) {
        newErrors.password = "Password must be at least 8 characters";
      } else if (password.length > 128) {
        newErrors.password = "Password must be less than 128 characters";
      } else if (!/[a-z]/.test(password)) {
        newErrors.password = "Password must contain at least one lowercase letter";
      } else if (!/[A-Z]/.test(password)) {
        newErrors.password = "Password must contain at least one uppercase letter";
      } else if (!/\d/.test(password)) {
        newErrors.password = "Password must contain at least one number";
      } else if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
        newErrors.password = "Password must contain at least one special character";
      }
    }

    // Confirm password validation (only for registration)
    if (!isLogin) {
      if (!confirmPassword) {
        newErrors.confirmPassword = "Please confirm your password";
      } else if (password !== confirmPassword) {
        newErrors.confirmPassword = "Passwords do not match";
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) {
      return;
    }

    setLoading(true);
    setGeneralError("");

    try {
      const endpoint = isLogin ? "/login" : "/register";
      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (data.success) {
        if (isLogin) {
          // Login successful - store token and log in
          if (data.token) {
            localStorage.setItem("auth_token", data.token);
            localStorage.setItem("user_email", email);
            onLogin(data.token);
            // Clear form
            setEmail("");
            setPassword("");
            setConfirmPassword("");
            setGeneralError("");
            setSuccessMessage("");
          }
        } else {
          // Registration successful - show success message and switch to login
          setSuccessMessage("Registration successful! Please login with your email and password.");
          setGeneralError("");
          // Clear password fields but keep email
          setPassword("");
          setConfirmPassword("");
          // Switch to login mode after a brief delay
          setTimeout(() => {
            setIsLogin(true);
            setSuccessMessage("Registration successful! Please login with your email and password.");
          }, 500);
        }
      } else {
        const errorMessage = data.message || "Authentication failed. Please try again.";
        setGeneralError(errorMessage);
        setSuccessMessage("");
        // If registration fails because email exists, suggest login
        if (!isLogin && errorMessage.includes("already registered")) {
          setTimeout(() => {
            setIsLogin(true);
            setGeneralError("Email already registered. Please login instead.");
          }, 2000);
        }
      }
    } catch (err) {
      setGeneralError("Network error. Please check your connection and try again.");
      console.error("Auth error:", err);
    } finally {
      setLoading(false);
    }
  };

  const getStrengthColor = () => {
    const score = passwordStrength.score;
    if (score < 2) return "#ef4444"; // red
    if (score < 3.5) return "#f59e0b"; // orange
    if (score < 4.5) return "#3b82f6"; // blue
    return "#10b981"; // green
  };

  const getStrengthText = () => {
    const score = passwordStrength.score;
    if (score < 2) return "Weak";
    if (score < 3.5) return "Fair";
    if (score < 4.5) return "Good";
    return "Strong";
  };

  return (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-header">
          <h1>Document Processor</h1>
          <p>Welcome! Please {isLogin ? "login" : "register"} to continue</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <div className="form-group">
            <label htmlFor="email">Email Address</label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrors({ ...errors, email: "" });
                setGeneralError("");
                setSuccessMessage("");
              }}
              className={errors.email ? "error-input" : ""}
              placeholder="Enter your email"
              disabled={loading}
            />
            {errors.email && <span className="error-text">{errors.email}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              type="password"
              id="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors({ ...errors, password: "" });
                setGeneralError("");
                setSuccessMessage("");
              }}
              className={errors.password ? "error-input" : ""}
              placeholder="Enter your password"
              disabled={loading}
            />
            {errors.password && <span className="error-text">{errors.password}</span>}

            {!isLogin && password && (
              <div className="password-strength">
                <div className="strength-bar-container">
                  <div
                    className="strength-bar"
                    style={{
                      width: `${(passwordStrength.score / 5) * 100}%`,
                      backgroundColor: getStrengthColor(),
                    }}
                  />
                </div>
                <div className="strength-text">
                  Password Strength: <span style={{ color: getStrengthColor() }}>{getStrengthText()}</span>
                </div>
              </div>
            )}

            {!isLogin && passwordRequirements.length > 0 && (
              <div className="password-requirements">
                <p className="requirements-title">Password must contain:</p>
                <ul>
                  {passwordRequirements.map((req, index) => {
                    let isMet = false;
                    if (req.includes("8 characters")) {
                      isMet = password.length >= 8;
                    } else if (req.includes("lowercase")) {
                      isMet = /[a-z]/.test(password);
                    } else if (req.includes("uppercase")) {
                      isMet = /[A-Z]/.test(password);
                    } else if (req.includes("number")) {
                      isMet = /\d/.test(password);
                    } else if (req.includes("special character")) {
                      isMet = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);
                    } else if (req.includes("128 characters")) {
                      isMet = password.length <= 128;
                    }
                    return (
                      <li key={index} className={isMet ? "met" : ""}>
                        {isMet ? "✓" : "○"} {req}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          {!isLogin && (
            <div className="form-group">
              <label htmlFor="confirmPassword">Confirm Password</label>
              <input
                type="password"
                id="confirmPassword"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setErrors({ ...errors, confirmPassword: "" });
                  setGeneralError("");
                  setSuccessMessage("");
                }}
                className={errors.confirmPassword ? "error-input" : ""}
                placeholder="Confirm your password"
                disabled={loading}
              />
              {errors.confirmPassword && (
                <span className="error-text">{errors.confirmPassword}</span>
              )}
            </div>
          )}

          {successMessage && (
            <div className="success-message">{successMessage}</div>
          )}
          {generalError && (
            <div className="general-error">{generalError}</div>
          )}

          <button type="submit" disabled={loading} className="auth-button">
            {loading ? (
              <>
                <span className="loading"></span> {isLogin ? "Logging in..." : "Registering..."}
              </>
            ) : (
              isLogin ? "Login" : "Register"
            )}
          </button>

          <div className="auth-switch">
            <p>
              {isLogin ? "Don't have an account? " : "Already have an account? "}
              <button
                type="button"
                onClick={() => {
                  setIsLogin(!isLogin);
                  setErrors({});
                  setGeneralError("");
                  setSuccessMessage("");
                  setPassword("");
                  setConfirmPassword("");
                }}
                className="switch-button"
              >
                {isLogin ? "Register" : "Login"}
              </button>
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}

export default Auth;

