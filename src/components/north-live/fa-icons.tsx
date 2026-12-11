"use client";

import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { config } from "@fortawesome/fontawesome-svg-core";
import {
  faArrowDown,
  faArrowUpFromBracket,
  faArrowUpRightFromSquare,
  faArrowsRotate,
  faAward,
  faBell,
  faBroom,
  faBullhorn,
  faCalendarDay,
  faCalendarDays,
  faCalendarWeek,
  faCarSide,
  faCashRegister,
  faCertificate,
  faChevronDown,
  faChevronLeft,
  faChevronRight,
  faCircleCheck,
  faCircleQuestion,
  faCircleXmark,
  faClock,
  faCommentDots,
  faCreditCard,
  faDownload,
  faFileCsv,
  faEnvelope,
  faEye,
  faEyeSlash,
  faFingerprint,
  faGear,
  faHourglassHalf,
  faLocationDot,
  faLock,
  faMagnifyingGlass,
  faMobileScreenButton,
  faMoneyBillWave,
  faMoon,
  faPaperPlane,
  faPhone,
  faPlus,
  faRightFromBracket,
  faRotateLeft,
  faSquarePlus,
  faStar,
  faSun,
  faTrashCan,
  faUserPlus,
  faTriangleExclamation,
  faTrophy,
  faUsers,
  faWallet,
  faWandMagicSparkles,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";

type IconProps = Omit<React.ComponentProps<typeof FontAwesomeIcon>, "icon">;

// The app sizes icons with Tailwind classes, so Font Awesome must not inject
// its own 1em stylesheet after them.
config.autoAddCss = false;

const make = (icon: React.ComponentProps<typeof FontAwesomeIcon>["icon"]) => {
  function FaIcon(props: IconProps) {
    return <FontAwesomeIcon icon={icon} {...props} />;
  }
  FaIcon.displayName = "FaIcon";
  return FaIcon;
};

/* Drop-in replacements for the Lucide names the app already used, so every
   screen keeps the same icon vocabulary while rendering Font Awesome. */
export const AlertTriangle = make(faTriangleExclamation);
export const ArrowDown = make(faArrowDown);
export const Award = make(faAward);
export const BadgeCheck = make(faCertificate);
export const Banknote = make(faCashRegister);
export const Bell = make(faBell);
export const BellRing = make(faBell);
export const CalendarDays = make(faCalendarDays);
export const CalendarRange = make(faCalendarWeek);
export const CheckCircle2 = make(faCircleCheck);
export const ChevronDown = make(faChevronDown);
export const ChevronLeft = make(faChevronLeft);
export const ChevronRight = make(faChevronRight);
export const Clock = make(faClock);
export const CreditCard = make(faCreditCard);
export const Download = make(faDownload);
export const FileCsv = make(faFileCsv);
export const ExternalLink = make(faArrowUpRightFromSquare);
export const Eye = make(faEye);
export const EyeOff = make(faEyeSlash);
export const Fingerprint = make(faFingerprint);
export const Lock = make(faLock);
export const LogOut = make(faRightFromBracket);
export const Mail = make(faEnvelope);
export const MapPin = make(faLocationDot);
export const Megaphone = make(faBullhorn);
export const MessageCircle = make(faCommentDots);
export const Phone = make(faPhone);
export const Plus = make(faPlus);
export const PlusSquare = make(faSquarePlus);
export const RefreshCw = make(faArrowsRotate);
export const RotateCcw = make(faRotateLeft);
export const Search = make(faMagnifyingGlass);
export const Send = make(faPaperPlane);
export const Settings = make(faGear);
export const Share = make(faArrowUpFromBracket);
export const Smartphone = make(faMobileScreenButton);
export const Sparkles = make(faWandMagicSparkles);
export const Star = make(faStar);
export const Trash2 = make(faTrashCan);
export const Trophy = make(faTrophy);
export const Users = make(faUsers);
export const UserPlus = make(faUserPlus);
export const Wallet = make(faWallet);
export const X = make(faXmark);
export const Sun = make(faSun);
export const Moon = make(faMoon);

/* Extra glyphs introduced with the redesign. */
export const CircleCheck = make(faCircleCheck);
export const CircleXmark = make(faCircleXmark);
export const MoneyBill = make(faMoneyBillWave);
export const CashRegister = make(faCashRegister);

/** Status chip glyphs: agendada, sem OTW, a caminho, limpando, finalizada, atrasada. */
export const STATUS_GLYPHS = {
  sched: faCalendarDay,
  warn: faTriangleExclamation,
  otw: faCarSide,
  clean: faBroom,
  done: faCircleCheck,
  late: faHourglassHalf,
  nodata: faCircleQuestion,
} as const;

export function StatusGlyph({
  status,
  className,
}: {
  status: keyof typeof STATUS_GLYPHS;
  className?: string;
}) {
  return (
    <FontAwesomeIcon
      icon={STATUS_GLYPHS[status]}
      className={className}
      aria-hidden="true"
    />
  );
}
