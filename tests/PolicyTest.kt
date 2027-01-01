package app.theremainder.mobile

fun main() {
    check(!Policy.needsCheck(8,0,false,false))
    check(Policy.needsCheck(8,1,false,false))
    check(Policy.needsCheck(8,0,true,false))
    check(Policy.needsCheck(8,0,false,true))
    check(!Policy.needsCheck(0,0,true,true))
    check(Policy.slideWidth(0f)==0f && Policy.slideHeight(0f)==0f)
    check(Policy.slideWidth(1f)==1f && Policy.slideHeight(1f)==1f)
    check(Policy.slideWidth(.5f)>Policy.slideHeight(.5f))
    check(Policy.slideOffset(266,266)==0f)
    check(Policy.slideOffset(96,266)<0f)
    for(i in 1..100){
        val prev=(i-1)/100f
        val next=i/100f
        check(Policy.slideWidth(next)>=Policy.slideWidth(prev))
        check(Policy.slideHeight(next)>=Policy.slideHeight(prev))
    }
    check(Policy.dockTop(25,2408,450)==25)
    check(Policy.dockTop(0,2408,450)==0)
    check(Policy.dockTop(2300,2408,450)==1958)
    check(Policy.dockTop(25,400,450)==0)
    check(Policy.offset(400,160,8,0) == 8)
    check(Policy.offset(400,160,8,200) == 120)
    check(Policy.offset(400,160,8,400) == 232)
    for (minute in 0..1440) {
        check(Policy.dockActive(minute,1,true,false,false)==(minute in 1020..1439))
        check(!Policy.dockActive(minute,0,true,false,false))
        check(!Policy.dockActive(minute,3,true,false,true))
        check(!Policy.dockActive(minute,2,false,false,false))
        check(!Policy.dockActive(minute,5,true,true,false))
    }
    for (center in listOf(0,540,1080)) {
        check(Policy.offset(1080,1080,20,center)==0)
        for (width in 406..1080) {
            val x=Policy.offset(1080,width,20,center)
            check(x>=0 && x+width<=1080)
        }
    }
    check(Policy.dockActive(600,1,true,false,false,600))
    check(!Policy.dockActive(599,1,true,false,false,600))
    val clock=Policy.clockBounds(1080,2408)
    check(clock.width==398 && clock.height==96 && clock.top==17)
    check(clock.side==11 && clock.panelHeight==266)
    check(Policy.clockBounds(2408,1080).width==clock.width)
    check(Policy.offset(1080,clock.width,20,540)==341)
    check(Policy.offset(1080,1080-2*clock.side,clock.side,540)==11)
    val start = 1380L * 60000
    val end = 1440L * 60000
    check(Policy.shouldRing(start,start,end,0,false,1))
    check(!Policy.shouldRing(start,start,end,0,true,1))
    check(!Policy.shouldRing(start,start,end,0,false,0))
    for (n in listOf(5L,10L,15L)) {
        val snooze = Policy.nextRing(start,n,end)
        check(!Policy.shouldRing(snooze-1,start,end,snooze,false,2))
        check(Policy.shouldRing(snooze,start,end,snooze,false,2))
    }
    check(Policy.nextRing(end-1000,15,end)==end)
    check(!Policy.shouldRing(end,start,end,0,false,1))
    val noon=720L*60000
    val evening=1080L*60000
    for(m in 0 until 1440) {
        val now=m*60000L+59999
        check(Policy.checkSlot(now)==m*60000L)
        val expected=when {
            m<720 -> 0
            m<1080 -> 720
            m<1380 -> m/30*30
            else -> m/5*5
        }
        check(Policy.noticeSlot(now,noon,evening,start)==expected*60000L)
    }
    println("Android policy checks passed")
}
