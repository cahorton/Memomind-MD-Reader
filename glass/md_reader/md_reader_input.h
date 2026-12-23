/*
 * HOGP Input extension (ID 4): rings, remotes and keyboards paired to the
 * glasses.
 *
 * A copy of the published ABI in MemoMind's GlassSDK
 * (include/gm_plugin_extensions.h, docs/INPUT.md, December 2026), for SDK
 * checkouts that predate it. md_reader.c includes this only when the SDK's
 * own definitions are missing, so a newer SDK always wins. The layout is
 * fixed by the firmware: a 40-byte event and an 8-byte function table.
 */
#ifndef MD_READER_INPUT_H
#define MD_READER_INPUT_H

#include "gm_plugin.h"

#define GM_PLUGIN_EXTENSION_INPUT UINT32_C(4)

typedef uint32_t gm_plugin_input_classes_t;
enum {
    GM_PLUGIN_INPUT_CLASS_KEY = UINT32_C(1) << 0,
    GM_PLUGIN_INPUT_CLASS_REL = UINT32_C(1) << 1,
    GM_PLUGIN_INPUT_CLASS_ABS = UINT32_C(1) << 2,
    GM_PLUGIN_INPUT_CLASS_TOUCH = UINT32_C(1) << 3,
    GM_PLUGIN_INPUT_CLASS_ALL = UINT32_C(0x0F),
};

/* Only the keys MD Reader uses; the full list has 61. */
typedef uint8_t gm_plugin_input_key_t;
enum {
    GM_PLUGIN_INPUT_KEY_UP = 0,
    GM_PLUGIN_INPUT_KEY_DOWN = 1,
    GM_PLUGIN_INPUT_KEY_LEFT = 2,
    GM_PLUGIN_INPUT_KEY_RIGHT = 3,
    GM_PLUGIN_INPUT_KEY_SELECT = 4,
    GM_PLUGIN_INPUT_KEY_BACK = 5,
    GM_PLUGIN_INPUT_KEY_HOME = 6,
    GM_PLUGIN_INPUT_KEY_NEXT = 8,
    GM_PLUGIN_INPUT_KEY_PREV = 9,
    GM_PLUGIN_INPUT_KEY_GAMEPAD_A = 14,
    GM_PLUGIN_INPUT_KEY_GAMEPAD_B = 15,
    GM_PLUGIN_INPUT_KEY_MOUSE_LEFT = 26,
    GM_PLUGIN_INPUT_KEY_MOUSE_RIGHT = 27,
    GM_PLUGIN_INPUT_KEY_REL_X = 29,
    GM_PLUGIN_INPUT_KEY_REL_HWHEEL = 32,
    GM_PLUGIN_INPUT_KEY_ABS_X = 33,
    GM_PLUGIN_INPUT_KEY_ABS_PRESSURE = 41,
    GM_PLUGIN_INPUT_KEY_TOUCH_DOWN = 42,
    GM_PLUGIN_INPUT_KEY_TOUCH_MOVE = 44,
    GM_PLUGIN_INPUT_KEY_TOUCH_TAP = 45,
    GM_PLUGIN_INPUT_KEY_TOUCH_LONG_PRESS = 47,
    GM_PLUGIN_INPUT_KEY_TOUCH_SWIPE_UP = 48,
    GM_PLUGIN_INPUT_KEY_TOUCH_SWIPE_DOWN = 49,
    GM_PLUGIN_INPUT_KEY_TOUCH_SWIPE_LEFT = 50,
    GM_PLUGIN_INPUT_KEY_TOUCH_SWIPE_RIGHT = 51,
    GM_PLUGIN_INPUT_KEY_PAGE_UP = 54,
    GM_PLUGIN_INPUT_KEY_PAGE_DOWN = 55,
    GM_PLUGIN_INPUT_KEY_SCROLL_UP = 56,
    GM_PLUGIN_INPUT_KEY_SCROLL_DOWN = 57,
    GM_PLUGIN_INPUT_KEY_LONG = 59,
};

typedef uint8_t gm_plugin_input_phase_t;
enum {
    GM_PLUGIN_INPUT_PHASE_DOWN = 0,
    GM_PLUGIN_INPUT_PHASE_UP = 1,
    GM_PLUGIN_INPUT_PHASE_REPEAT = 2,
    GM_PLUGIN_INPUT_PHASE_MOVE = 3,
    GM_PLUGIN_INPUT_PHASE_CANCEL = 4,
};

typedef uint8_t gm_plugin_input_source_t;
enum {
    GM_PLUGIN_INPUT_SOURCE_DIGITIZER = 4,
};

typedef uint8_t gm_plugin_input_axis_t;
enum {
    GM_PLUGIN_INPUT_AXIS_WHEEL = 7,
    GM_PLUGIN_INPUT_AXIS_HWHEEL = 8,
};

typedef struct gm_plugin_input_event {
    uint16_t struct_size;
    gm_plugin_input_key_t key;
    gm_plugin_input_phase_t phase;
    gm_plugin_input_source_t source;
    gm_plugin_input_axis_t axis;
    uint8_t report_id;
    uint8_t reserved0;
    int32_t value;
    int32_t norm_value;
    int32_t x;
    int32_t y;
    uint16_t modifiers;
    uint16_t usage_page;
    uint16_t usage_id;
    uint16_t reserved1;
    uint32_t application;
    uint32_t timestamp_ms;
} gm_plugin_input_event_t;

typedef void (*gm_plugin_input_callback_t)(
    void *context, const gm_plugin_input_event_t *event);

typedef struct gm_plugin_input_extension_api {
    gm_plugin_result_t (*subscribe)(gm_plugin_input_classes_t classes,
                                    gm_plugin_input_callback_t callback,
                                    void *context);
    void (*unsubscribe)(void);
} gm_plugin_input_extension_api_t;

#endif
