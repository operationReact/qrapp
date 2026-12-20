export const ORDERING_MODES=[
 {value:"REGULAR_ONLY",label:"Regular orders only",description:"Immediate ordering only"},
 {value:"BOTH",label:"Regular + pre-orders",description:"Available now and on future dates"},
 {value:"PREORDER_ONLY",label:"Pre-orders only",description:"Available exclusively for scheduled pickup"}
];
export const modeLabel = value => ORDERING_MODES.find(mode=>mode.value===value)?.label || "Regular orders only";
