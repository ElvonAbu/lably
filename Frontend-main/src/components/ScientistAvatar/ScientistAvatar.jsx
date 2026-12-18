import { useState } from "react";

// Profile picture of the scientist (`photoUrl` from the booking's scientistSnapshot); the placeholder is used
// when it is missing or fails to load.
function ScientistAvatar({ photoUrl, className = "" }) {
  const [failed, setFailed] = useState(false);

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt=""
        className={className}
        draggable="false"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <svg viewBox="0 0 56 56" aria-hidden="true" className={className}>
      <rect width="56" height="56" fill="#EFE5FD" />
      <circle cx="28" cy="22" r="10" fill="#B58AF5" />
      <path d="M8 56c0-11 9-19 20-19s20 8 20 19z" fill="#B58AF5" />
    </svg>
  );
}

export default ScientistAvatar;
