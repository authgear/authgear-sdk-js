package com.authgear.capacitor;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class ColorParserTest {
    @Test
    public void nullGivesNull() {
        assertNull(AuthgearPlugin.parseColorInt(null));
    }

    @Test
    public void opaqueColor() {
        assertEquals(Integer.valueOf(0xff336699), AuthgearPlugin.parseColorInt("ff336699"));
    }

    @Test
    public void halfTransparentBlack() {
        assertEquals(Integer.valueOf(0x80000000), AuthgearPlugin.parseColorInt("80000000"));
    }
}
