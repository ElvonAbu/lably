import { useState, useRef, useEffect } from "react";

import "./FloatingButtons.css";
import { Icon } from "@iconify/react";

/*
 * Test tube (the booking button on the found screen).
 * The number badge is drawn in HTML on the button's corner, not inside the
 * svg, so it stays sharp and readable at any size.
 */
function TestTubeBackIcon() {
  return (
    <svg
      viewBox="0 0 173 173"
      fill="none"
      aria-hidden="true"
      className="map-tube-icon"
    >
      <path opacity="0.75" d="M15.4358 123.095L113.64 24.8907C113.789 24.742 113.924 24.5122 114.059 24.2825C115.1 22.4984 115.208 20.7954 115.046 18.5383C114.762 14.7134 115.668 12.6455 117.519 11.2669C119.966 9.42879 128.44 9.80723 144.294 25.6611C160.148 41.5149 160.512 49.9757 158.674 52.422C157.296 54.2736 155.228 55.1657 151.403 54.8954C149.146 54.7332 147.443 54.8278 145.659 55.882C145.416 56.0172 145.199 56.1523 145.051 56.301L46.8461 154.506C33.3575 167.994 20.4771 165.94 12.3001 157.763L12.2461 157.709L12.192 157.655C3.98803 149.464 1.93365 136.584 15.4358 123.095Z" fill="#81D4FA"/>
      <path opacity="0.39" d="M134.845 31.4027C126.249 22.8067 119.708 18.4952 114.991 16.5625C114.964 17.1707 114.964 17.8465 115.018 18.5763C115.14 20.1847 115.099 21.5092 114.707 22.7797C118.991 25.0909 124.357 28.9293 130.939 35.0924C140.4 43.9587 144.914 50.6489 146.793 55.3659C148.037 54.9063 149.307 54.8252 150.821 54.8928C149.915 50.1623 145.928 42.472 134.845 31.4027Z" fill="#1D44B3"/>
      <path d="M73.1933 65.5493L15.7789 122.896C1.77671 136.885 3.54726 149.968 11.6837 158.104C19.8201 166.227 32.8762 168.038 46.9054 154.009L137.866 63.5625L73.1933 65.5493Z" fill="#7A11F1"/>
      <path d="M60.9014 110.861C64.6784 110.861 67.7403 107.8 67.7403 104.022C67.7403 100.245 64.6784 97.1836 60.9014 97.1836C57.1244 97.1836 54.0625 100.245 54.0625 104.022C54.0625 107.8 57.1244 110.861 60.9014 110.861Z" fill="#7A11F1"/>
      <path d="M130.515 56.4899C134.069 56.4899 136.949 53.6096 136.949 50.0565C136.949 46.5034 134.069 43.623 130.515 43.623C126.962 43.623 124.082 46.5034 124.082 50.0565C124.082 53.6096 126.962 56.4899 130.515 56.4899Z" fill="#5909B5"/>
      <path opacity="0.69" d="M99.0304 81.4065C101.217 81.4065 102.99 79.6335 102.99 77.4464C102.99 75.2593 101.217 73.4863 99.0304 73.4863C96.8433 73.4863 95.0703 75.2593 95.0703 77.4464C95.0703 79.6335 96.8433 81.4065 99.0304 81.4065Z" fill="white"/>
      <path d="M79.957 103.434C82.9428 103.434 85.3633 101.013 85.3633 98.0273C85.3633 95.0416 82.9428 92.6211 79.957 92.6211C76.9712 92.6211 74.5508 95.0416 74.5508 98.0273C74.5508 101.013 76.9712 103.434 79.957 103.434Z" fill="#7A11F1"/>
      <path d="M86.183 84.7097C87.3325 84.7097 88.2644 83.7778 88.2644 82.6283C88.2644 81.4787 87.3325 80.5469 86.183 80.5469C85.0334 80.5469 84.1016 81.4787 84.1016 82.6283C84.1016 83.7778 85.0334 84.7097 86.183 84.7097Z" fill="#00EDCD"/>
      <path opacity="0.6" d="M125.957 19.8105C130.296 22.6218 134.242 26.0277 137.648 29.8932" strokeWidth="5.66981" strokeMiterlimit="10" strokeLinecap="round" stroke="white"/>
      <path d="M137.906 63.488C136.77 64.4881 133.08 65.1504 123.376 66.6642C118.227 67.4751 111.928 68.286 104.698 68.8807C82.0319 70.7594 66.7458 67.6643 75.8147 63.961C83.0997 60.9876 108.969 61.6363 125.16 62.1499C132.972 62.4067 138.798 62.7176 137.906 63.488Z" fill="#7A11F1"/>
      <path opacity="0.6" d="M15.731 139.877C13.4063 138.918 14.3524 136.255 15.731 134.863L106.961 41.2132C112.503 35.4826 117.571 31.5901 120.41 34.2932C123.586 37.3072 122.572 42.7134 110.124 53.8773L22.7051 136.552C22.0158 137.242 18.0557 140.837 15.731 139.877Z" fill="white"/>
    </svg>
  );
}

function FloatingButtons({
    variant = "home",
    backIcon = "arrow", // "arrow" | "tube"
    badgeCount = 0, // number shown on the tube: how many tests are in the checkout
    onBack,
    onMenu,
    menuItems = [],
}) {

    const [menuOpen, setMenuOpen] = useState(false);

    const wrapperRef = useRef(null);

    useEffect(() => {

        function handleClickOutside(event) {

            if (
                wrapperRef.current &&
                !wrapperRef.current.contains(event.target)
            ) {

                setMenuOpen(false);

            }

        }

        if (menuOpen) {

            document.addEventListener("mousedown", handleClickOutside);

        }

        return () => {

            document.removeEventListener("mousedown", handleClickOutside);

        };

    }, [menuOpen]);

    const handleHamburgerClick = () => {

        if (menuItems.length > 0) {

            setMenuOpen((prev) => !prev);

            return;

        }

        if (onMenu) onMenu();

    };

    return (

        <>

            {variant === "search" && (

                <button
                    className="map-floating-btn map-back-btn"
                    aria-label={
                        backIcon === "tube"
                            ? badgeCount > 0
                                ? `Checkout, ${badgeCount} ${badgeCount === 1 ? "test" : "tests"}`
                                : "Checkout"
                            : "Go back"
                    }
                    onClick={onBack}
                >

                    {backIcon === "tube" ? (

                        <>
                            <TestTubeBackIcon />

                            {badgeCount > 0 && (
                                // key = number, so the badge pops every time it changes
                                <span key={badgeCount} className="map-tube-badge">
                                    {badgeCount > 9 ? "9+" : badgeCount}
                                </span>
                            )}
                        </>

                    ) : (

                        <Icon
                            icon="mdi:arrow-left"
                            width="22"
                        />

                    )}

                </button>

            )}

            <div className="fb-menu-wrapper" ref={wrapperRef}>

                <button

                    className={
                        menuOpen
                            ? "map-floating-btn map-logo-btn fb-hamburger active"
                            : "map-floating-btn map-logo-btn fb-hamburger"
                    }

                    aria-label="Menu"

                    aria-expanded={menuOpen}

                    onClick={handleHamburgerClick}

                >

                    <Icon
                        icon={menuOpen ? "mdi:close" : "material-symbols:menu-rounded"}
                        width="24"
                        className="fb-hamburger-icon"
                    />

                </button>

                {menuOpen && menuItems.length > 0 && (

                    <div className="fb-menu-panel">

                        <ul className="fb-menu-list">

                            {menuItems.map((item, index) => (

                                <li key={index}>

                                    <button

                                        type="button"

                                        className="fb-menu-item"

                                        disabled={item.disabled}

                                        onClick={() => {

                                            item.onClick?.();

                                            setMenuOpen(false);

                                        }}

                                    >

                                        {item.disabled && item.loadingLabel
                                            ? item.loadingLabel
                                            : item.label}

                                    </button>

                                </li>

                            ))}

                        </ul>

                    </div>

                )}

            </div>

        </>

    );

}

export default FloatingButtons;