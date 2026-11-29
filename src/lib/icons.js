// Font Awesome 6 icons as inline SVG (tree-shaken: only icons imported here ship).
import {
  faCircleDot, faGears, faGear, faBolt, faDharmachakra, faTemperatureHalf, faFilter, faCarSide, faLifeRing, faCarBattery,
  faOilCan, faLightbulb, faArrowsUpDown, faCircleNodes, faFan, faCloudShowersHeavy, faSnowflake, faVolumeHigh, faCouch,
  faCar, faShieldHalved, faWrench, faLocationDot, faStar, faStarHalfStroke, faShareNodes, faPhone, faMagnifyingGlass,
  faSliders, faXmark, faChevronLeft, faChevronRight, faChevronDown, faArrowRight, faCheck, faCircleCheck,
  faTriangleExclamation, faCircleInfo, faRoute, faClock, faStore, faCopy, faDownload, faLink, faBars, faHouse, faBoxOpen,
  faCommentDots, faUser, faRightFromBracket, faPlus, faPen, faTrash, faEye, faEyeSlash, faChartLine, faLayerGroup,
  faCrosshairs, faMap, faGripVertical, faImage, faFlag, faReply, faCertificate, faHandshake, faTag, faScaleBalanced,
  faUserGear, faArrowUp, faArrowDown, faClone, faLock, faScrewdriverWrench, faMedal, faBullhorn, faAnglesRight,
  faMinus, faExpand, faWifi, faLocationArrow, faEnvelope, faCircleQuestion, faHeadset, faTags, faList, faArrowLeft,
  faTruckPickup, faVanShuttle, faTruck, faTemperatureLow, faDroplet, faCamera,
} from '@fortawesome/free-solid-svg-icons';
import { faWhatsapp, faFacebookF, faInstagram, faTiktok, faXTwitter, faTelegram, faGoogle } from '@fortawesome/free-brands-svg-icons';
import { faStar as faStarRegular } from '@fortawesome/free-regular-svg-icons';

// Custom radiator icon (Font Awesome format): top & bottom tanks, filler cap, finned core.
const RADIATOR_PATH = [
  'M380 8h48v32h-48z',
  'M72 44h368a32 32 0 0 1 32 32v44H40V76a32 32 0 0 1 32-32z',
  'M40 392h432v44a32 32 0 0 1-32 32H72a32 32 0 0 1-32-32z',
  ...Array.from({ length: 9 }, (_, i) => `M${68 + i * 46} 144h22v224h-22z`),
  'M0 72h32v32H0z', 'M480 408h32v32h-32z',
].join(' ');
const faRadiator = { prefix: 'nee', iconName: 'radiator', icon: [512, 512, [], '', RADIATOR_PATH] };

const ICONS = {
  radiator: faRadiator, pickup: faTruckPickup, van: faVanShuttle, truck: faTruck, cool: faTemperatureLow, drop: faDroplet, camera: faCamera,
  'circle-dot': faCircleDot, gears: faGears, gear: faGear, bolt: faBolt, wheel: faDharmachakra, temp: faTemperatureHalf,
  filter: faFilter, 'car-side': faCarSide, tire: faLifeRing, battery: faCarBattery, oil: faOilCan, bulb: faLightbulb,
  'up-down': faArrowsUpDown, nodes: faCircleNodes, fan: faFan, rain: faCloudShowersHeavy, snow: faSnowflake,
  audio: faVolumeHigh, couch: faCouch, car: faCar, shield: faShieldHalved, wrench: faWrench, pin: faLocationDot,
  star: faStar, 'star-half': faStarHalfStroke, 'star-empty': faStarRegular, share: faShareNodes, phone: faPhone,
  search: faMagnifyingGlass, sliders: faSliders, close: faXmark, 'chev-left': faChevronLeft, 'chev-right': faChevronRight,
  'chev-down': faChevronDown, 'arrow-right': faArrowRight, 'arrow-left': faArrowLeft, check: faCheck, 'check-circle': faCircleCheck,
  warn: faTriangleExclamation, info: faCircleInfo, route: faRoute, clock: faClock, store: faStore, copy: faCopy,
  download: faDownload, link: faLink, menu: faBars, home: faHouse, box: faBoxOpen, comment: faCommentDots, user: faUser,
  logout: faRightFromBracket, plus: faPlus, pen: faPen, trash: faTrash, eye: faEye, 'eye-off': faEyeSlash, chart: faChartLine,
  layers: faLayerGroup, crosshairs: faCrosshairs, map: faMap, grip: faGripVertical, image: faImage, flag: faFlag,
  reply: faReply, cert: faCertificate, handshake: faHandshake, tag: faTag, scale: faScaleBalanced, 'user-gear': faUserGear,
  up: faArrowUp, down: faArrowDown, clone: faClone, lock: faLock, tools: faScrewdriverWrench, medal: faMedal,
  bullhorn: faBullhorn, chevrons: faAnglesRight, minus: faMinus, expand: faExpand, wifi: faWifi, locate: faLocationArrow,
  mail: faEnvelope, question: faCircleQuestion, headset: faHeadset, tags: faTags, list: faList,
  whatsapp: faWhatsapp, facebook: faFacebookF, instagram: faInstagram, tiktok: faTiktok, x: faXTwitter,
  telegram: faTelegram, google: faGoogle,
};

/** Inline SVG for an icon. Decorative by default; pass a label for meaningful icons. */
export function icon(name, { label, className = '' } = {}) {
  const def = ICONS[name] || ICONS.wrench;
  const [w, h, , , path] = def.icon;
  const d = Array.isArray(path) ? path.join(' ') : path;
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="i ${className}" width="1em" height="1em" viewBox="0 0 ${w} ${h}" ${a11y}><path fill="currentColor" d="${d}"/></svg>`;
}

/** Category → icon. Unknown categories fall back to the radiator icon. */
export const CATEGORY_ICONS = {
  'Saloon / Sedan': 'car-side', 'SUV & 4x4': 'car', Pickup: 'pickup', 'Van & Bus': 'van', Truck: 'truck',
};

export const categoryIcon = (category) => icon(CATEGORY_ICONS[category] || 'radiator');
export const iconPath = (name) => ICONS[name] || ICONS.radiator;
