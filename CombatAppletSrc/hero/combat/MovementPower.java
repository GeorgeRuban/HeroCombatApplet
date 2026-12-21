package hero.combat;
import hero.*;
/** Class representing a movement power, starting with running
 * @see Move
 * @author George Ruban gruban@geocities.com
 * @version 0.1 12/5/97 */
public class MovementPower extends ActionPower
{   
    /** Maximum number of hexes this move will take the character.
     * Each hex is 2 meters in "real life". */
    public int distance;
    
    /** Default movement power. */
    public MovementPower(String name)
    {
        this.name = name;
    }

    /** Default movement power. */
    public MovementPower(String name, int distance)
    {
        this.name = name;
        this.distance = distance;
        // default endurance cost 1/5", round
        this.enduranceCost = (distance + 2) / 5; 
    }

    /** Returns the maximum <EM>move</EM> implied by the power,
    * direction 0 (uninitialized).*/
    public Action getAction()
    {
        return getMove(distance, 0);
    }

    /** Returns a move in distance and direction, if possible. */
    public Move getMove(int distance, int direction)
    {
        if(distance > this.distance) distance = this.distance;
        Move m = new Move(name, distance, direction);
        m.copy(super.getAction());

        // base endurance on distance fraction
        m.enduranceCost = Math.round((float)m.distance/this.distance * 
                                     this.enduranceCost);
        return m;
    }

    /** Returns a half-move in distance and direction, if possible. */
    public Move getHalfMove(int distance, int direction)
    {
        if(distance > (this.distance+1) / 2) distance = (this.distance+1) / 2;
        Move m = new Move(name, distance, direction);
        m.copy(super.getAction());

        // base endurance on distance fraction
        m.enduranceCost = Math.round((float)m.distance/this.distance * 
                                     this.enduranceCost);
        return m;
    }
    
    /** Makes a deep copy of this power. */
    public Object clone()
    {
        MovementPower m = new MovementPower(name);
        m.copy(this);
        return m;
    }
    
    /** Copies another power into this one. */
    public void copy(MovementPower orig)
    {
        super.copy(orig);
        distance = orig.distance;
    } 
}







