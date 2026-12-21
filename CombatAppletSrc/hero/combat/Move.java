package hero.combat;
import hero.*;
public class Move extends Action
{
    /** Number of hexes or inches this move will take the character.
     * Each hex is 2 meters in "real life". */
    public int distance;
    
    /** Direction of movement: +1 for right, -1 for left. 0 for uninitialized.
     * When we move to 2D, this will be on a 1-6 scale for hex facing. */
    public int direction;
    
    public String toString()
    {
        StringBuffer sb = new StringBuffer(80);
        if(direction == 1) sb.append('+');
        else if(direction == -1) sb.append('-');
        sb.append(distance).append("\" ").append(super.toString());
        return sb.toString();
    }    
    
    public Move(String name, int distance, int direction)
    {
        super(name, (distance + 2) / 5); // default endurance cost 1/5", round
        this.distance = distance;
        this.direction = direction;
    }

    /** Returns >0 if this move is "at least as good as" the input move,
     * <0 if this move is "worse" than the input move, 0 if couldn't
     * decide. Compares distance, first - if equal, compares enduranceCost
     * and DCV. If some are better and others worse, returns 0.
     * If both are equal, compares enduranceCost.
     * Mainly useful to strip out the running from fliers' repertoires... */
    public int compareTo(Move m)
    {
        if(distance > m.distance) return 1;
        if(distance < m.distance) return -1;
        
        if(DCV >= m.DCV && enduranceCost <= m.enduranceCost) return 1;
        if(DCV <= m.DCV && enduranceCost >= m.enduranceCost) return -1;
        return 0;
    }

    /** Throws an IllegalArgumentException. 
     * A Move can't have a preceding half-move. */
    public void setHalfMove(Move halfMove)
    {
        if(halfMove != null) throw new 
            IllegalArgumentException(this + 
                                     ": move can't have preceding halfMove.");
    }

    /** Needed for comparison of actions done by Vector.indexOf(),
     *  (mis)used by CombatHero and HeroLister. 
     * Different distances have to compare equal - sorry!*/
    public boolean equals(Object o)
    {
        if(!(o instanceof Move)) return false;
        Move m = (Move)o;
        return m.direction == direction && super.equals(m);
    }
    
}

